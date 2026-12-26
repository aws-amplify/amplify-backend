import { describe, it, mock } from 'node:test';
import assert from 'node:assert';
import {
  ConversationMessage,
  ConversationTurnEvent,
  ExecutableTool,
  StreamingResponseChunk,
  ToolDefinition,
} from './types';
import { BedrockConverseAdapter } from './bedrock_converse_adapter';
import {
  BedrockRuntimeClient,
  ContentBlock,
  ConverseCommand,
  ConverseCommandInput,
  ConverseCommandOutput,
  ConverseStreamCommandOutput,
  ConverseStreamOutput,
  Message,
  StopReason,
  ToolConfiguration,
  ToolInputSchema,
  ToolResultContentBlock,
} from '@aws-sdk/client-bedrock-runtime';
import { ConversationTurnEventToolsProvider } from './event-tools-provider';
import { randomBytes, randomUUID } from 'node:crypto';
import { ConversationMessageHistoryRetriever } from './conversation_message_history_retriever';
import { UserAgentProvider } from './user_agent_provider';

void describe('Bedrock converse adapter', () => {
  const commonEvent: Readonly<ConversationTurnEvent> = {
    conversationId: 'testConversationId',
    currentMessageId: 'testCurrentMessageId',
    graphqlApiEndpoint: '',
    messageHistoryQuery: {
      getQueryName: '',
      getQueryInputTypeName: '',
      listQueryName: '',
      listQueryInputTypeName: '',
    },
    modelConfiguration: {
      modelId: 'testModelId',
      systemPrompt: 'testSystemPrompt',
      inferenceConfiguration: {
        maxTokens: 124,
        temperature: 234,
        topP: 345,
      },
    },
    request: { headers: { authorization: '' } },
    responseMutation: {
      name: '',
      inputTypeName: '',
      selectionSet: '',
    },
  };

  const messages: Array<ConversationMessage> = [
    {
      role: 'user',
      content: [
        {
          text: 'event message',
        },
      ],
    },
  ];
  const messageHistoryRetriever = new ConversationMessageHistoryRetriever(
    commonEvent,
  );
  const messageHistoryRetrieverMockGetEventMessages = mock.method(
    messageHistoryRetriever,
    'getMessageHistory',
    () => {
      return Promise.resolve(messages);
    },
  );

  [false, true].forEach((streamResponse) => {
    // This is a common set of use cases that both streaming and non-streaming version must support.
    void describe(`${streamResponse ? 'with' : 'without'} streaming`, () => {
      void it('calls bedrock to get conversation response', async () => {
        const event: ConversationTurnEvent = {
          ...commonEvent,
        };

        const bedrockClient = new BedrockRuntimeClient();
        const content = [{ text: 'block1' }, { text: 'block2' }];
        const bedrockResponse = mockBedrockResponse(content, streamResponse);
        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(bedrockResponse),
        );

        const adapter = new BedrockConverseAdapter(
          event,
          [],
          bedrockClient,
          undefined,
          messageHistoryRetriever,
        );

        if (streamResponse) {
          const chunks: Array<StreamingResponseChunk> =
            await askBedrockWithStreaming(adapter);
          // Assertion below is verbose on purpose to assert that correct indexes are rendered.
          // See mockConverseStreamCommandOutput below of how split chunks are mocked.
          assert.deepStrictEqual(chunks, [
            {
              accumulatedTurnContent: [
                {
                  text: 'b',
                },
              ],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockText: 'b',
              contentBlockIndex: 0,
              contentBlockDeltaIndex: 0,
              p: 'testPadding',
            },
            {
              accumulatedTurnContent: [
                {
                  text: 'block1',
                },
              ],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockText: 'lock1',
              contentBlockIndex: 0,
              contentBlockDeltaIndex: 1,
              p: 'testPadding',
            },
            {
              accumulatedTurnContent: [
                {
                  text: 'block1',
                },
              ],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockIndex: 0,
              contentBlockDoneAtIndex: 1,
            },
            {
              accumulatedTurnContent: [
                {
                  text: 'block1',
                },
                {
                  text: 'b',
                },
              ],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockText: 'b',
              contentBlockIndex: 1,
              contentBlockDeltaIndex: 0,
              p: 'testPadding',
            },
            {
              accumulatedTurnContent: [
                {
                  text: 'block1',
                },
                {
                  text: 'block2',
                },
              ],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockText: 'lock2',
              contentBlockIndex: 1,
              contentBlockDeltaIndex: 1,
              p: 'testPadding',
            },
            {
              accumulatedTurnContent: [
                {
                  text: 'block1',
                },
                {
                  text: 'block2',
                },
              ],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockIndex: 1,
              contentBlockDoneAtIndex: 1,
            },
            {
              accumulatedTurnContent: [
                {
                  text: 'block1',
                },
                {
                  text: 'block2',
                },
              ],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockIndex: 1,
              stopReason: 'end_turn',
            },
          ]);
        } else {
          const responseContent = await adapter.askBedrock();
          assert.deepStrictEqual(responseContent, content);
        }

        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 1);
        const bedrockRequest = bedrockClientSendMock.mock.calls[0]
          .arguments[0] as unknown as ConverseCommand;
        const expectedBedrockInput: ConverseCommandInput = {
          messages: messages as Array<Message>,
          modelId: event.modelConfiguration.modelId,
          inferenceConfig: event.modelConfiguration.inferenceConfiguration,
          system: [
            {
              text: event.modelConfiguration.systemPrompt,
            },
          ],
          toolConfig: undefined,
        };
        assert.deepStrictEqual(bedrockRequest.input, expectedBedrockInput);
      });

      void it('uses executable tools while calling bedrock', async () => {
        const additionalToolOutput: ToolResultContentBlock = {
          text: 'additionalToolOutput',
        };
        const additionalTool: ExecutableTool = {
          name: 'additionalTool',
          description: 'additional tool description',
          inputSchema: {
            json: {
              required: ['additionalToolRequiredProperty'],
            },
          },
          execute: () => Promise.resolve(additionalToolOutput),
        };
        const eventToolOutput: ToolResultContentBlock = {
          text: 'eventToolOutput',
        };
        const eventTool: ExecutableTool = {
          name: 'eventTool',
          description: 'event tool description',
          inputSchema: {
            json: {
              required: ['eventToolRequiredProperty'],
            },
          },
          execute: () => Promise.resolve(eventToolOutput),
        };

        const event: ConversationTurnEvent = {
          ...commonEvent,
        };

        const bedrockClient = new BedrockRuntimeClient();
        const bedrockResponseQueue: Array<
          ConverseCommandOutput | ConverseStreamCommandOutput
        > = [];
        const additionalToolUse1 = {
          toolUseId: randomUUID().toString(),
          name: additionalTool.name,
          input: 'additionalToolInput1',
        };
        const additionalToolUse2 = {
          toolUseId: randomUUID().toString(),
          name: additionalTool.name,
          input: 'additionalToolInput2',
        };
        const additionalToolUseBedrockResponse = mockBedrockResponse(
          [
            {
              toolUse: additionalToolUse1,
            },
            {
              toolUse: additionalToolUse2,
            },
          ],
          streamResponse,
        );
        bedrockResponseQueue.push(additionalToolUseBedrockResponse);
        const eventToolUse1 = {
          toolUseId: randomUUID().toString(),
          name: eventTool.name,
          input: 'eventToolInput1',
        };
        const eventToolUse2 = {
          toolUseId: randomUUID().toString(),
          name: eventTool.name,
          input: 'eventToolInput2',
        };
        const eventToolUseBedrockResponse = mockBedrockResponse(
          [
            {
              toolUse: eventToolUse1,
            },
            {
              toolUse: eventToolUse2,
            },
          ],
          streamResponse,
        );
        bedrockResponseQueue.push(eventToolUseBedrockResponse);
        const content = [
          {
            text: 'finalResponse',
          },
        ];
        const finalBedrockResponse = mockBedrockResponse(
          content,
          streamResponse,
        );
        bedrockResponseQueue.push(finalBedrockResponse);

        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(bedrockResponseQueue.shift()),
        );

        const eventToolsProvider = new ConversationTurnEventToolsProvider(
          event,
        );
        mock.method(eventToolsProvider, 'getEventTools', () => [eventTool]);

        const adapter = new BedrockConverseAdapter(
          event,
          [additionalTool],
          bedrockClient,
          eventToolsProvider,
          messageHistoryRetriever,
        );
        if (streamResponse) {
          const chunks: Array<StreamingResponseChunk> =
            await askBedrockWithStreaming(adapter);
          const responseText = chunks.reduce((acc, next) => {
            if (next.contentBlockText) {
              acc += next.contentBlockText;
            }
            return acc;
          }, '');
          assert.strictEqual(responseText, 'finalResponse');
        } else {
          const responseContent = await adapter.askBedrock();
          assert.deepStrictEqual(responseContent, content);
        }

        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 3);
        const expectedToolConfig: ToolConfiguration = {
          tools: [
            {
              toolSpec: {
                name: eventTool.name,
                description: eventTool.description,
                inputSchema: eventTool.inputSchema as ToolInputSchema,
              },
            },
            {
              toolSpec: {
                name: additionalTool.name,
                description: additionalTool.description,
                inputSchema: additionalTool.inputSchema as ToolInputSchema,
              },
            },
          ],
        };
        const expectedBedrockInputCommonProperties = {
          modelId: event.modelConfiguration.modelId,
          inferenceConfig: event.modelConfiguration.inferenceConfiguration,
          system: [
            {
              text: event.modelConfiguration.systemPrompt,
            },
          ],
          toolConfig: expectedToolConfig,
        };
        const bedrockRequest1 = bedrockClientSendMock.mock.calls[0]
          .arguments[0] as unknown as ConverseCommand;
        const expectedBedrockInput1: ConverseCommandInput = {
          messages: messages as Array<Message>,
          ...expectedBedrockInputCommonProperties,
        };
        assert.deepStrictEqual(bedrockRequest1.input, expectedBedrockInput1);
        const bedrockRequest2 = bedrockClientSendMock.mock.calls[1]
          .arguments[0] as unknown as ConverseCommand;
        const expectedBedrockInput2: ConverseCommandInput = {
          messages: [
            ...(messages as Array<Message>),
            {
              role: 'assistant',
              content: [
                { toolUse: additionalToolUse1 },
                { toolUse: additionalToolUse2 },
              ],
            },
            {
              role: 'user',
              content: [
                {
                  toolResult: {
                    content: [additionalToolOutput],
                    status: 'success',
                    toolUseId: additionalToolUse1.toolUseId,
                  },
                },
                {
                  toolResult: {
                    content: [additionalToolOutput],
                    status: 'success',
                    toolUseId: additionalToolUse2.toolUseId,
                  },
                },
              ],
            },
          ],
          ...expectedBedrockInputCommonProperties,
        };
        assert.deepStrictEqual(bedrockRequest2.input, expectedBedrockInput2);
        const bedrockRequest3 = bedrockClientSendMock.mock.calls[2]
          .arguments[0] as unknown as ConverseCommand;
        assert.ok(expectedBedrockInput2.messages);
        const expectedBedrockInput3: ConverseCommandInput = {
          messages: [
            ...expectedBedrockInput2.messages,
            {
              role: 'assistant',
              content: [{ toolUse: eventToolUse1 }, { toolUse: eventToolUse2 }],
            },
            {
              role: 'user',
              content: [
                {
                  toolResult: {
                    content: [eventToolOutput],
                    status: 'success',
                    toolUseId: eventToolUse1.toolUseId,
                  },
                },
                {
                  toolResult: {
                    content: [eventToolOutput],
                    status: 'success',
                    toolUseId: eventToolUse2.toolUseId,
                  },
                },
              ],
            },
          ],
          ...expectedBedrockInputCommonProperties,
        };
        assert.deepStrictEqual(bedrockRequest3.input, expectedBedrockInput3);
      });

      void it('executable tool error is reported to bedrock', async () => {
        const tool: ExecutableTool = {
          name: 'testTool',
          description: 'tool description',
          inputSchema: {
            json: {},
          },
          execute: () => Promise.reject(new Error('Test tool error')),
        };

        const event: ConversationTurnEvent = {
          ...commonEvent,
        };

        const bedrockClient = new BedrockRuntimeClient();
        const bedrockResponseQueue: Array<
          ConverseCommandOutput | ConverseStreamCommandOutput
        > = [];
        const toolUse = {
          toolUseId: randomUUID().toString(),
          name: tool.name,
          input: 'testTool',
        };
        const toolUseBedrockResponse = mockBedrockResponse(
          [
            {
              toolUse,
            },
          ],
          streamResponse,
        );
        bedrockResponseQueue.push(toolUseBedrockResponse);
        const content = [{ text: 'finalResponse' }];
        const finalBedrockResponse = mockBedrockResponse(
          content,
          streamResponse,
        );
        bedrockResponseQueue.push(finalBedrockResponse);

        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(bedrockResponseQueue.shift()),
        );

        const adapter = new BedrockConverseAdapter(
          event,
          [tool],
          bedrockClient,
          undefined,
          messageHistoryRetriever,
        );
        if (streamResponse) {
          const chunks: Array<StreamingResponseChunk> =
            await askBedrockWithStreaming(adapter);
          const responseText = chunks.reduce((acc, next) => {
            if (next.contentBlockText) {
              acc += next.contentBlockText;
            }
            return acc;
          }, '');
          assert.strictEqual(responseText, 'finalResponse');
        } else {
          const responseContent = await adapter.askBedrock();
          assert.deepStrictEqual(responseContent, content);
        }

        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 2);
        const bedrockRequest2 = bedrockClientSendMock.mock.calls[1]
          .arguments[0] as unknown as ConverseCommand;
        assert.deepStrictEqual(bedrockRequest2.input.messages?.pop(), {
          role: 'user',
          content: [
            {
              toolResult: {
                content: [
                  {
                    text: 'Error: Test tool error',
                  },
                ],
                status: 'error',
                toolUseId: toolUse.toolUseId,
              },
            },
          ],
        } as Message);
      });

      void it('executable tool error of unknown type is reported to bedrock', async () => {
        const tool: ExecutableTool = {
          name: 'testTool',
          description: 'tool description',
          inputSchema: {
            json: {},
          },
          // This is intentional to cover logical branch that test for error type.
          // eslint-disable-next-line prefer-promise-reject-errors
          execute: () => Promise.reject('Test tool error'),
        };

        const event: ConversationTurnEvent = {
          ...commonEvent,
        };

        const bedrockClient = new BedrockRuntimeClient();
        const bedrockResponseQueue: Array<
          ConverseCommandOutput | ConverseStreamCommandOutput
        > = [];
        const toolUse = {
          toolUseId: randomUUID().toString(),
          name: tool.name,
          input: 'testTool',
        };
        const toolUseBedrockResponse = mockBedrockResponse(
          [
            {
              toolUse,
            },
          ],
          streamResponse,
        );
        bedrockResponseQueue.push(toolUseBedrockResponse);
        const content = [{ text: 'finalResponse' }];
        const finalBedrockResponse = mockBedrockResponse(
          content,
          streamResponse,
        );
        bedrockResponseQueue.push(finalBedrockResponse);

        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(bedrockResponseQueue.shift()),
        );

        const adapter = new BedrockConverseAdapter(
          event,
          [tool],
          bedrockClient,
          undefined,
          messageHistoryRetriever,
        );
        if (streamResponse) {
          const chunks: Array<StreamingResponseChunk> =
            await askBedrockWithStreaming(adapter);
          const responseText = chunks.reduce((acc, next) => {
            if (next.contentBlockText) {
              acc += next.contentBlockText;
            }
            return acc;
          }, '');
          assert.strictEqual(responseText, 'finalResponse');
        } else {
          const responseContent = await adapter.askBedrock();
          assert.deepStrictEqual(responseContent, content);
        }

        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 2);
        const bedrockRequest2 = bedrockClientSendMock.mock.calls[1]
          .arguments[0] as unknown as ConverseCommand;
        assert.deepStrictEqual(bedrockRequest2.input.messages?.pop(), {
          role: 'user',
          content: [
            {
              toolResult: {
                content: [
                  {
                    text: 'unknown error occurred',
                  },
                ],
                status: 'error',
                toolUseId: toolUse.toolUseId,
              },
            },
          ],
        } as Message);
      });

      void it('returns client tool input block when client tool is requested and ignores executable tools', async () => {
        const additionalToolOutput: ToolResultContentBlock = {
          text: 'additionalToolOutput',
        };
        const additionalTool: ExecutableTool = {
          name: 'additionalTool',
          description: 'additional tool description',
          inputSchema: {
            json: {
              required: ['additionalToolRequiredProperty'],
            },
          },
          execute: () => Promise.resolve(additionalToolOutput),
        };
        const clientTool: ToolDefinition = {
          name: 'clientTool',
          description: 'client tool description',
          inputSchema: {
            json: {
              required: ['clientToolRequiredProperty'],
            },
          },
        };

        const event: ConversationTurnEvent = {
          ...commonEvent,
          toolsConfiguration: {
            clientTools: [clientTool],
          },
        };

        const bedrockClient = new BedrockRuntimeClient();
        const bedrockResponseQueue: Array<
          ConverseCommandOutput | ConverseStreamCommandOutput
        > = [];
        const additionalToolUse = {
          toolUseId: randomUUID().toString(),
          name: additionalTool.name,
          input: 'additionalToolInput',
        };
        const clientToolUse = {
          toolUseId: randomUUID().toString(),
          name: clientTool.name,
          input: 'clientToolInput',
        };
        const toolUseBedrockResponse = mockBedrockResponse(
          [
            {
              toolUse: additionalToolUse,
            },
            { toolUse: clientToolUse },
          ],
          streamResponse,
        );
        bedrockResponseQueue.push(toolUseBedrockResponse);

        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(bedrockResponseQueue.shift()),
        );

        const adapter = new BedrockConverseAdapter(
          event,
          [additionalTool],
          bedrockClient,
          undefined,
          messageHistoryRetriever,
        );

        if (streamResponse) {
          const chunks: Array<StreamingResponseChunk> =
            await askBedrockWithStreaming(adapter);
          assert.deepStrictEqual(chunks, [
            {
              accumulatedTurnContent: [{ toolUse: clientToolUse }],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockIndex: 0,
              contentBlockToolUse: JSON.stringify({ toolUse: clientToolUse }),
            },
            {
              accumulatedTurnContent: [{ toolUse: clientToolUse }],
              conversationId: event.conversationId,
              associatedUserMessageId: event.currentMessageId,
              contentBlockIndex: 0,
              stopReason: 'tool_use',
            },
          ]);
        } else {
          const responseContent = await adapter.askBedrock();
          assert.deepStrictEqual(responseContent, [
            {
              toolUse: clientToolUse,
            },
          ]);
        }

        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 1);
        const expectedToolConfig: ToolConfiguration = {
          tools: [
            {
              toolSpec: {
                name: additionalTool.name,
                description: additionalTool.description,
                inputSchema: additionalTool.inputSchema as ToolInputSchema,
              },
            },
            {
              toolSpec: {
                name: clientTool.name,
                description: clientTool.description,
                inputSchema: clientTool.inputSchema as ToolInputSchema,
              },
            },
          ],
        };
        const expectedBedrockInputCommonProperties = {
          modelId: event.modelConfiguration.modelId,
          inferenceConfig: event.modelConfiguration.inferenceConfiguration,
          system: [
            {
              text: event.modelConfiguration.systemPrompt,
            },
          ],
          toolConfig: expectedToolConfig,
        };
        const bedrockRequest = bedrockClientSendMock.mock.calls[0]
          .arguments[0] as unknown as ConverseCommand;
        const expectedBedrockInput: ConverseCommandInput = {
          messages: messages as Array<Message>,
          ...expectedBedrockInputCommonProperties,
        };
        assert.deepStrictEqual(bedrockRequest.input, expectedBedrockInput);
      });

      void it('keeps reasoning blocks in the tool use loop but not in the response', async () => {
        const toolOutput: ToolResultContentBlock = {
          text: 'toolOutput',
        };
        const tool: ExecutableTool = {
          name: 'toolId',
          description: 'tool description',
          inputSchema: {
            json: {},
          },
          execute: () => Promise.resolve(toolOutput),
        };
        const event: ConversationTurnEvent = {
          ...commonEvent,
        };

        const bedrockClient = new BedrockRuntimeClient();
        const bedrockResponseQueue: Array<
          ConverseCommandOutput | ConverseStreamCommandOutput
        > = [];
        // Claude models that think by default return the text written between tool calls
        // as reasoning blocks, with empty text unless thinking display is enabled.
        const toolUseReasoningBlock: ContentBlock.ReasoningContentMember = {
          reasoningContent: {
            reasoningText: { text: '', signature: 'signature1' },
          },
        };
        const toolUseBlock: ContentBlock.ToolUseMember = {
          toolUse: {
            toolUseId: randomUUID().toString(),
            name: tool.name,
            input: { test: 'input' },
          },
        };
        bedrockResponseQueue.push(
          mockBedrockResponse(
            [toolUseReasoningBlock, toolUseBlock],
            streamResponse,
          ),
        );
        const redactedReasoningBlock: ContentBlock.ReasoningContentMember = {
          reasoningContent: {
            redactedContent: new Uint8Array([1, 2, 3]),
          },
        };
        const finalReasoningBlock: ContentBlock.ReasoningContentMember = {
          reasoningContent: {
            reasoningText: { text: 'thinking', signature: 'signature2' },
          },
        };
        const finalTextBlock: ContentBlock.TextMember = {
          text: 'finalResponse',
        };
        bedrockResponseQueue.push(
          mockBedrockResponse(
            [redactedReasoningBlock, finalReasoningBlock, finalTextBlock],
            streamResponse,
          ),
        );
        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(bedrockResponseQueue.shift()),
        );

        const adapter = new BedrockConverseAdapter(
          event,
          [tool],
          bedrockClient,
          undefined,
          messageHistoryRetriever,
        );

        if (streamResponse) {
          const chunks: Array<StreamingResponseChunk> =
            await askBedrockWithStreaming(adapter);
          for (const chunk of chunks) {
            assert.strictEqual(chunk.contentBlockIndex, 0);
            assert.ok(
              chunk.accumulatedTurnContent.every(
                (block) => !block.reasoningContent && block.text !== '',
              ),
            );
          }
          assert.deepStrictEqual(chunks[chunks.length - 1], {
            accumulatedTurnContent: [finalTextBlock],
            conversationId: event.conversationId,
            associatedUserMessageId: event.currentMessageId,
            contentBlockIndex: 0,
            stopReason: 'end_turn',
          });
        } else {
          const responseContent = await adapter.askBedrock();
          assert.deepStrictEqual(responseContent, [finalTextBlock]);
        }

        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 2);
        const secondRequest = bedrockClientSendMock.mock.calls[1]
          .arguments[0] as unknown as ConverseCommand;
        assert.deepStrictEqual(secondRequest.input.messages, [
          ...messages,
          {
            role: 'assistant',
            content: [toolUseReasoningBlock, toolUseBlock],
          },
          {
            role: 'user',
            content: [
              {
                toolResult: {
                  toolUseId: toolUseBlock.toolUse.toolUseId,
                  content: [toolOutput],
                  status: 'success',
                },
              },
            ],
          },
        ]);
      });

      if (streamResponse) {
        void it('skips a reasoning block with no text, signature, or redacted content', async () => {
          const toolOutput: ToolResultContentBlock = {
            text: 'toolOutput',
          };
          const tool: ExecutableTool = {
            name: 'toolId',
            description: 'tool description',
            inputSchema: {
              json: {},
            },
            execute: () => Promise.resolve(toolOutput),
          };
          const event: ConversationTurnEvent = {
            ...commonEvent,
          };
          // Deltas that carry none of the three fields must not be replayed.
          const emptyReasoningBlock: ContentBlock.ReasoningContentMember = {
            reasoningContent: {
              reasoningText: { text: '', signature: '' },
            },
          };
          const toolUseBlock: ContentBlock.ToolUseMember = {
            toolUse: {
              toolUseId: randomUUID().toString(),
              name: tool.name,
              input: { test: 'input' },
            },
          };
          const bedrockClient = new BedrockRuntimeClient();
          const bedrockResponseQueue: Array<
            ConverseCommandOutput | ConverseStreamCommandOutput
          > = [
            mockBedrockResponse(
              [emptyReasoningBlock, toolUseBlock],
              streamResponse,
            ),
            mockBedrockResponse([{ text: 'finalResponse' }], streamResponse),
          ];
          const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
            Promise.resolve(bedrockResponseQueue.shift()),
          );
          const adapter = new BedrockConverseAdapter(
            event,
            [tool],
            bedrockClient,
            undefined,
            messageHistoryRetriever,
          );

          await askBedrockWithStreaming(adapter);

          assert.strictEqual(bedrockClientSendMock.mock.calls.length, 2);
          const secondRequest = bedrockClientSendMock.mock.calls[1]
            .arguments[0] as unknown as ConverseCommand;
          assert.deepStrictEqual(secondRequest.input.messages, [
            ...messages,
            {
              role: 'assistant',
              content: [toolUseBlock],
            },
            {
              role: 'user',
              content: [
                {
                  toolResult: {
                    toolUseId: toolUseBlock.toolUse.toolUseId,
                    content: [toolOutput],
                    status: 'success',
                  },
                },
              ],
            },
          ]);
        });
      }

      void it('does not save reasoning or empty text when it precedes a client tool', async () => {
        const clientTool: ToolDefinition = {
          name: 'clientTool',
          description: 'client tool description',
          inputSchema: {
            json: {},
          },
        };
        const event: ConversationTurnEvent = {
          ...commonEvent,
          toolsConfiguration: {
            clientTools: [clientTool],
          },
        };
        const clientToolUse = {
          toolUseId: randomUUID().toString(),
          name: clientTool.name,
          input: { test: 'input' },
        };
        const reasoningBlock: ContentBlock.ReasoningContentMember = {
          reasoningContent: {
            reasoningText: { text: '', signature: 'signature1' },
          },
        };
        const bedrockClient = new BedrockRuntimeClient();
        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(
            mockBedrockResponse(
              [reasoningBlock, { toolUse: clientToolUse }],
              streamResponse,
            ),
          ),
        );
        const adapter = new BedrockConverseAdapter(
          event,
          [],
          bedrockClient,
          undefined,
          messageHistoryRetriever,
        );

        if (streamResponse) {
          const chunks: Array<StreamingResponseChunk> =
            await askBedrockWithStreaming(adapter);
          assert.deepStrictEqual(
            chunks[chunks.length - 1].accumulatedTurnContent,
            [{ toolUse: clientToolUse }],
          );
          for (const chunk of chunks) {
            assert.ok(
              chunk.accumulatedTurnContent.every(
                (block) => !block.reasoningContent && block.text !== '',
              ),
            );
          }
        } else {
          const responseContent = await adapter.askBedrock();
          assert.deepStrictEqual(responseContent, [{ toolUse: clientToolUse }]);
        }
        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 1);
      });

      void it('drops empty text blocks persisted next to other content', async () => {
        const event: ConversationTurnEvent = {
          ...commonEvent,
        };
        const history: Array<ConversationMessage> = [
          { role: 'user', content: [{ text: 'question' }] },
          {
            role: 'assistant',
            content: [{ text: '' }, { text: 'answer' }],
          },
          { role: 'user', content: [{ text: 'follow up' }] },
        ];
        const historyRetriever = new ConversationMessageHistoryRetriever(event);
        mock.method(historyRetriever, 'getMessageHistory', () =>
          Promise.resolve(history),
        );

        const bedrockClient = new BedrockRuntimeClient();
        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(
            mockBedrockResponse([{ text: 'response' }], streamResponse),
          ),
        );

        const adapter = new BedrockConverseAdapter(
          event,
          [],
          bedrockClient,
          undefined,
          historyRetriever,
        );
        if (streamResponse) {
          await askBedrockWithStreaming(adapter);
        } else {
          await adapter.askBedrock();
        }

        const bedrockRequest = bedrockClientSendMock.mock.calls[0]
          .arguments[0] as unknown as ConverseCommand;
        assert.deepStrictEqual(bedrockRequest.input.messages, [
          { role: 'user', content: [{ text: 'question' }] },
          { role: 'assistant', content: [{ text: 'answer' }] },
          { role: 'user', content: [{ text: 'follow up' }] },
        ]);
      });

      void it('drops an empty text block next to a tool use and keeps a message of only empty text', async () => {
        const event: ConversationTurnEvent = {
          ...commonEvent,
        };
        const toolUse = {
          toolUseId: 'tool-use-1',
          name: 'clientTool',
          input: { test: 'input' },
        };
        const history: Array<ConversationMessage> = [
          { role: 'user', content: [{ text: 'question' }] },
          {
            role: 'assistant',
            content: [{ text: '' }, { toolUse }],
          },
          {
            role: 'assistant',
            content: [{ text: '' }, { text: '' }],
          },
        ];
        const historyRetriever = new ConversationMessageHistoryRetriever(event);
        mock.method(historyRetriever, 'getMessageHistory', () =>
          Promise.resolve(history),
        );

        const bedrockClient = new BedrockRuntimeClient();
        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(
            mockBedrockResponse([{ text: 'response' }], streamResponse),
          ),
        );

        const adapter = new BedrockConverseAdapter(
          event,
          [],
          bedrockClient,
          undefined,
          historyRetriever,
        );
        if (streamResponse) {
          await askBedrockWithStreaming(adapter);
        } else {
          await adapter.askBedrock();
        }

        const bedrockRequest = bedrockClientSendMock.mock.calls[0]
          .arguments[0] as unknown as ConverseCommand;
        assert.deepStrictEqual(bedrockRequest.input.messages, [
          { role: 'user', content: [{ text: 'question' }] },
          { role: 'assistant', content: [{ toolUse }] },
          { role: 'assistant', content: [{ text: '' }, { text: '' }] },
        ]);
      });

      void it('decodes base64 encoded images', async () => {
        const event: ConversationTurnEvent = {
          ...commonEvent,
        };

        const fakeImagePayload = randomBytes(32);

        messageHistoryRetrieverMockGetEventMessages.mock.mockImplementationOnce(
          () => {
            return Promise.resolve([
              {
                id: '',
                conversationId: '',
                role: 'user',
                content: [
                  {
                    image: {
                      format: 'png',
                      source: {
                        bytes: fakeImagePayload.toString('base64'),
                      },
                    },
                  },
                ],
              },
            ]);
          },
        );

        const bedrockClient = new BedrockRuntimeClient();
        const content = [{ text: 'block1' }, { text: 'block2' }];
        const bedrockResponse = mockBedrockResponse(content, streamResponse);
        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(bedrockResponse),
        );

        await new BedrockConverseAdapter(
          event,
          [],
          bedrockClient,
          undefined,
          messageHistoryRetriever,
        ).askBedrock();

        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 1);
        const bedrockRequest = bedrockClientSendMock.mock.calls[0]
          .arguments[0] as unknown as ConverseCommand;
        assert.deepStrictEqual(bedrockRequest.input.messages, [
          {
            role: 'user',
            content: [
              {
                image: {
                  format: 'png',
                  source: {
                    bytes: fakeImagePayload,
                  },
                },
              },
            ],
          },
        ]);
      });

      void it('decodes base64 encoded documents', async () => {
        const event: ConversationTurnEvent = {
          ...commonEvent,
        };

        const fakeDocumentPayload = randomBytes(32);

        messageHistoryRetrieverMockGetEventMessages.mock.mockImplementationOnce(
          () => {
            return Promise.resolve([
              {
                id: '',
                conversationId: '',
                role: 'user',
                content: [
                  {
                    document: {
                      name: 'test',
                      format: 'doc',
                      source: {
                        bytes: fakeDocumentPayload.toString('base64'),
                      },
                    },
                  },
                ],
              },
            ]);
          },
        );

        const bedrockClient = new BedrockRuntimeClient();
        const content = [{ text: 'block1' }, { text: 'block2' }];
        const bedrockResponse = mockBedrockResponse(content, streamResponse);
        const bedrockClientSendMock = mock.method(bedrockClient, 'send', () =>
          Promise.resolve(bedrockResponse),
        );

        await new BedrockConverseAdapter(
          event,
          [],
          bedrockClient,
          undefined,
          messageHistoryRetriever,
        ).askBedrock();

        assert.strictEqual(bedrockClientSendMock.mock.calls.length, 1);
        const bedrockRequest = bedrockClientSendMock.mock.calls[0]
          .arguments[0] as unknown as ConverseCommand;
        assert.deepStrictEqual(bedrockRequest.input.messages, [
          {
            role: 'user',
            content: [
              {
                document: {
                  format: 'doc',
                  name: 'test',
                  source: {
                    bytes: fakeDocumentPayload,
                  },
                },
              },
            ],
          },
        ]);
      });
    });
  });

  void it('handles tool use with empty input when streaming', async () => {
    const toolOutput: ToolResultContentBlock = {
      text: 'additionalToolOutput',
    };
    const toolExecuteMock = mock.fn<
      (input: unknown) => Promise<ToolResultContentBlock>
    >(() => Promise.resolve(toolOutput));
    const tool: ExecutableTool = {
      name: 'toolId',
      description: 'tool description',
      inputSchema: {
        json: {},
      },
      execute: toolExecuteMock,
    };

    const event: ConversationTurnEvent = {
      ...commonEvent,
    };

    const bedrockClient = new BedrockRuntimeClient();
    const bedrockResponseQueue: Array<
      ConverseCommandOutput | ConverseStreamCommandOutput
    > = [];
    const toolUse1 = {
      toolUseId: randomUUID().toString(),
      name: tool.name,
      input: undefined,
    };
    const toolUse2 = {
      toolUseId: randomUUID().toString(),
      name: tool.name,
      input: '',
    };
    const toolUseBedrockResponse = mockBedrockResponse(
      [
        {
          toolUse: toolUse1,
        },
        {
          toolUse: toolUse2,
        },
      ],
      true,
    );
    bedrockResponseQueue.push(toolUseBedrockResponse);
    const content = [
      {
        text: 'finalResponse',
      },
    ];
    const finalBedrockResponse = mockBedrockResponse(content, true);
    bedrockResponseQueue.push(finalBedrockResponse);

    mock.method(bedrockClient, 'send', () =>
      Promise.resolve(bedrockResponseQueue.shift()),
    );

    const adapter = new BedrockConverseAdapter(
      event,
      [tool],
      bedrockClient,
      undefined,
      messageHistoryRetriever,
    );

    const chunks: Array<StreamingResponseChunk> =
      await askBedrockWithStreaming(adapter);
    const responseText = chunks.reduce((acc, next) => {
      if (next.contentBlockText) {
        acc += next.contentBlockText;
      }
      return acc;
    }, '');
    assert.strictEqual(responseText, 'finalResponse');

    assert.strictEqual(toolExecuteMock.mock.calls.length, 2);
    assert.deepStrictEqual(toolExecuteMock.mock.calls[0].arguments[0], {});
    assert.deepStrictEqual(toolExecuteMock.mock.calls[1].arguments[0], {});
  });

  void it('logs streaming progress sparsely', async () => {
    const event: ConversationTurnEvent = {
      ...commonEvent,
    };

    const bedrockClient = new BedrockRuntimeClient();
    const bedrockResponseQueue: Array<
      ConverseCommandOutput | ConverseStreamCommandOutput
    > = [];
    const numberOfBlocks = 512;
    const content = Array.from({ length: numberOfBlocks }, (v, k) => {
      return {
        text: `block${k}`,
      };
    });
    const bedrockResponse = mockBedrockResponse(content, true);
    bedrockResponse.$metadata.requestId = 'testRequestId';
    bedrockResponseQueue.push(bedrockResponse);

    mock.method(bedrockClient, 'send', () =>
      Promise.resolve(bedrockResponseQueue.shift()),
    );

    const consoleInfoMock = mock.fn<(data: string) => void>();
    const consoleErrorMock = mock.fn<(data: string) => void>();
    const consoleLogMock = mock.fn<(data: string) => void>();
    const consoleDebugMock = mock.fn<(data: string) => void>();
    const consoleMock = {
      info: consoleInfoMock,
      error: consoleErrorMock,
      log: consoleLogMock,
      debug: consoleDebugMock,
    } as unknown as Console;
    const adapter = new BedrockConverseAdapter(
      event,
      [],
      bedrockClient,
      undefined,
      messageHistoryRetriever,
      undefined,
      consoleMock,
    );

    await askBedrockWithStreaming(adapter);

    const progressCalls = consoleInfoMock.mock.calls.filter((call) =>
      call.arguments[0].includes(
        'chunks from Bedrock Converse Stream response',
      ),
    );
    assert.strictEqual(progressCalls.length, 3);
    assert.strictEqual(
      progressCalls[0].arguments[0],
      'Processed 1000 chunks from Bedrock Converse Stream response, requestId=testRequestId',
    );
    assert.strictEqual(
      progressCalls[1].arguments[0],
      'Processed 2000 chunks from Bedrock Converse Stream response, requestId=testRequestId',
    );
    // each block is decomposed into 4 chunks + start and stop of whole message.
    const expectedNumberOfAllChunks = numberOfBlocks * 4 + 2;
    assert.strictEqual(
      progressCalls[2].arguments[0],
      `Completed processing ${expectedNumberOfAllChunks.toString()} chunks from Bedrock Converse Stream response, requestId=testRequestId`,
    );
  });

  void it('throws if tool is duplicated', () => {
    assert.throws(
      () =>
        new BedrockConverseAdapter(
          {
            ...commonEvent,
            toolsConfiguration: {
              clientTools: [
                {
                  // this one overlaps with executable tools below
                  name: 'duplicateName3',
                  description: '',
                  inputSchema: { json: {} },
                },
                {
                  name: 'duplicateName4',
                  description: '',
                  inputSchema: { json: {} },
                },
                {
                  name: 'duplicateName4',
                  description: '',
                  inputSchema: { json: {} },
                },
              ],
            },
          },
          [
            {
              name: 'duplicateName1',
              description: '',
              inputSchema: { json: {} },
              execute: () => Promise.reject(new Error()),
            },
            {
              name: 'duplicateName1',
              description: '',
              inputSchema: { json: {} },
              execute: () => Promise.reject(new Error()),
            },
            {
              name: 'duplicateName2',
              description: '',
              inputSchema: { json: {} },
              execute: () => Promise.reject(new Error()),
            },
            {
              name: 'duplicateName2',
              description: '',
              inputSchema: { json: {} },
              execute: () => Promise.reject(new Error()),
            },
            {
              name: 'duplicateName3',
              description: '',
              inputSchema: { json: {} },
              execute: () => Promise.reject(new Error()),
            },
          ],
        ),
      (error: Error) => {
        assert.strictEqual(
          error.message,
          'Tools must have unique names. Duplicate tools: duplicateName1, duplicateName2, duplicateName3, duplicateName4.',
        );
        return true;
      },
    );
  });

  void it('adds user agent middleware', async () => {
    const event: ConversationTurnEvent = {
      ...commonEvent,
    };

    const bedrockClient = new BedrockRuntimeClient();
    const addMiddlewareMock = mock.method(bedrockClient.middlewareStack, 'add');
    const userAgentProvider = new UserAgentProvider(
      {} as unknown as ConversationTurnEvent,
    );
    mock.method(userAgentProvider, 'getUserAgent', () => 'testUserAgent');

    new BedrockConverseAdapter(
      event,
      [],
      bedrockClient,
      undefined,
      messageHistoryRetriever,
      userAgentProvider,
    );

    assert.strictEqual(addMiddlewareMock.mock.calls.length, 1);
    const middlewareHandler = addMiddlewareMock.mock.calls[0].arguments[0];
    const options = addMiddlewareMock.mock.calls[0].arguments[1];
    assert.strictEqual(options.name, 'amplify-user-agent-injector');
    const args: {
      request: {
        headers: Record<string, string>;
      };
    } = {
      request: {
        headers: {},
      },
    };
    // @ts-expect-error We mock subset of middleware inputs here.
    await middlewareHandler(mock.fn(), {})(args);
    assert.strictEqual(
      args.request.headers['x-amz-user-agent'],
      'testUserAgent',
    );
  });
});

const askBedrockWithStreaming = async (
  adapter: BedrockConverseAdapter,
): Promise<Array<StreamingResponseChunk>> => {
  const chunks: Array<StreamingResponseChunk> = [];
  for await (const chunk of adapter.askBedrockStreaming()) {
    chunks.push(chunk);
  }
  return chunks;
};

const mockBedrockResponse = (
  contentBlocks: Array<ContentBlock>,
  streamResponse: boolean,
): ConverseStreamCommandOutput | ConverseCommandOutput => {
  if (streamResponse) {
    return mockConverseStreamCommandOutput(contentBlocks);
  }
  return mockConverseCommandOutput(contentBlocks);
};
const mockConverseCommandOutput = (
  contentBlocks: Array<ContentBlock>,
): ConverseCommandOutput => {
  let stopReason: StopReason = 'end_turn';
  if (contentBlocks.find((block) => block.toolUse)) {
    stopReason = 'tool_use';
  }
  return {
    $metadata: {},
    metrics: undefined,
    output: {
      message: {
        role: 'assistant',
        content: contentBlocks,
      },
    },
    stopReason,
    usage: undefined,
  };
};

const mockConverseStreamCommandOutput = (
  contentBlocks: Array<ContentBlock>,
): ConverseStreamCommandOutput => {
  const streamItems: Array<ConverseStreamOutput> = [];
  let stopReason: StopReason | undefined;
  streamItems.push({
    messageStart: {
      role: 'assistant',
    },
  });
  for (let i = 0; i < contentBlocks.length; i++) {
    const block = contentBlocks[i];
    if (block.toolUse) {
      stopReason = 'tool_use';
      streamItems.push({
        contentBlockStart: {
          contentBlockIndex: i,
          start: {
            toolUse: {
              toolUseId: block.toolUse.toolUseId,
              name: block.toolUse.name,
            },
          },
        },
      });
      const input = block.toolUse.input
        ? JSON.stringify(block.toolUse.input)
        : undefined;
      streamItems.push({
        contentBlockDelta: {
          contentBlockIndex: i,
          delta: {
            toolUse: {
              // simulate chunked input
              input: input?.substring(0, 1),
            },
          },
        },
      });
      if (input && input.length > 1) {
        streamItems.push({
          contentBlockDelta: {
            contentBlockIndex: i,
            delta: {
              toolUse: {
                // simulate chunked input
                input: input.substring(1),
              },
            },
          },
        });
      }
      streamItems.push({
        contentBlockStop: {
          contentBlockIndex: i,
        },
      });
    } else if (block.text) {
      stopReason = 'end_turn';
      streamItems.push({
        contentBlockStart: {
          contentBlockIndex: i,
          start: undefined,
        },
      });
      const input = block.text;
      streamItems.push({
        contentBlockDelta: {
          contentBlockIndex: i,
          delta: {
            // simulate chunked input
            text: input.substring(0, 1),
          },
          // @ts-expect-error padding is sent by Bedrock but not in their API.
          p: 'testPadding',
        },
      });
      if (input.length > 1) {
        streamItems.push({
          contentBlockDelta: {
            contentBlockIndex: i,
            delta: {
              // simulate chunked input
              text: input.substring(1),
            },
            // @ts-expect-error padding is sent by Bedrock but not in their API.
            p: 'testPadding',
          },
        });
      }
      streamItems.push({
        contentBlockStop: {
          contentBlockIndex: i,
        },
      });
    } else if (block.reasoningContent) {
      // Bedrock streams reasoning without a content block start.
      if (block.reasoningContent.redactedContent) {
        streamItems.push({
          contentBlockDelta: {
            contentBlockIndex: i,
            delta: {
              reasoningContent: {
                redactedContent: block.reasoningContent.redactedContent,
              },
            },
          },
        });
      } else {
        const reasoningText = block.reasoningContent.reasoningText;
        streamItems.push({
          contentBlockDelta: {
            contentBlockIndex: i,
            delta: { reasoningContent: { text: reasoningText?.text ?? '' } },
          },
        });
        streamItems.push({
          contentBlockDelta: {
            contentBlockIndex: i,
            delta: {
              reasoningContent: { signature: reasoningText?.signature ?? '' },
            },
          },
        });
      }
      streamItems.push({
        contentBlockStop: {
          contentBlockIndex: i,
        },
      });
    } else {
      throw new Error('Unsupported block type');
    }
  }
  streamItems.push({
    messageStop: {
      stopReason: stopReason,
    },
  });
  return {
    $metadata: {},
    stream: (async function* (): AsyncGenerator<ConverseStreamOutput> {
      for (const streamItem of streamItems) {
        yield streamItem;
      }
    })(),
  };
};
