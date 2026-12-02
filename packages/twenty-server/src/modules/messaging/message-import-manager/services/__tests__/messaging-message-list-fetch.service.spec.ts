import { MessageChannelSyncStage, MessageFolderPendingSyncAction } from 'twenty-shared/types';

import { MessagingMessageListFetchService } from '../messaging-message-list-fetch.service';
import { type MessageBatchImportResult } from '../messaging-messages-import.service';

const workspaceId = 'workspace-id';
const messageChannelId = 'message-channel-id';
const folderId = 'folder-id';
const nextSyncCursor = '{"highestUid":740,"uidValidity":1}';

const buildMessageChannel = () =>
  ({
    id: messageChannelId,
    workspaceId,
    syncCursor: null,
    syncStage: MessageChannelSyncStage.MESSAGE_LIST_FETCH_SCHEDULED,
    pendingGroupEmailsAction: undefined,
    connectedAccount: {
      id: 'connected-account-id',
      handle: 'avery@fpl.dev',
      handleAliases: ['avery@fpl.dev'],
    },
    messageFolders: [
      {
        id: folderId,
        pendingSyncAction: MessageFolderPendingSyncAction.NONE,
        syncCursor: '{"highestUid":739,"uidValidity":1}',
        externalId: 'INBOX',
        name: 'INBOX',
      },
    ],
  }) as any;

const buildService = ({
  importResult,
  messageLists,
}: {
  importResult?: MessageBatchImportResult;
  messageLists?: any[];
}) => {
  const cacheStorage = {
    mdel: jest.fn().mockResolvedValue(undefined),
    setAdd: jest.fn().mockResolvedValue(undefined),
    set: jest.fn().mockResolvedValue(undefined),
    getSetLength: jest.fn().mockResolvedValue(1),
  };
  const messageChannelSyncStatusService = {
    markAsMessagesListFetchOngoing: jest.fn().mockResolvedValue(undefined),
    markAsMessagesImportScheduled: jest.fn().mockResolvedValue(undefined),
    markAsMessageSyncCompleted: jest.fn().mockResolvedValue(undefined),
  };
  const workspaceOrmManager = {
    executeInWorkspaceContext: jest.fn(async (fn: () => Promise<unknown>) =>
      fn(),
    ),
    getRepositoryWithoutPermissionChecks: jest.fn(() => ({
      find: jest.fn().mockResolvedValue([]),
    })),
  };
  const messageChannelRepository = {
    findOne: jest.fn().mockResolvedValue(buildMessageChannel()),
  };
  const messagingGetMessageListService = {
    getMessageLists: jest.fn().mockResolvedValue(
      messageLists ?? [
        {
          messageExternalIds: ['INBOX:740'],
          messageExternalIdsToDelete: [],
          nextSyncCursor,
          previousSyncCursor: '{"highestUid":739,"uidValidity":1}',
          folderId,
        },
      ],
    ),
  };
  const messagingMessagesImportService = {
    processMessageBatchImport: jest
      .fn()
      .mockResolvedValue(importResult ?? 'completed'),
  };
  const messagingCursorService = {
    updateCursor: jest.fn().mockResolvedValue(undefined),
  };
  const service = new MessagingMessageListFetchService(
    cacheStorage as any,
    messageChannelSyncStatusService as any,
    workspaceOrmManager as any,
    messageChannelRepository as any,
    messagingGetMessageListService as any,
    {
      handleDriverException: jest.fn().mockResolvedValue(undefined),
    } as any,
    {
      deleteMessagesChannelMessageAssociationsAndRelatedOrphans: jest
        .fn()
        .mockResolvedValue(undefined),
    } as any,
    messagingCursorService as any,
    messagingMessagesImportService as any,
    {
      syncMessageFolders: jest
        .fn()
        .mockImplementation(async ({ messageChannel }) =>
          messageChannel.messageFolders,
        ),
    } as any,
    {
      processGroupEmailActions: jest.fn().mockResolvedValue(undefined),
    } as any,
    {
      processFolderActions: jest.fn().mockResolvedValue(null),
    } as any,
  );

  return {
    service,
    messagingCursorService,
    messagingMessagesImportService,
    messageChannelSyncStatusService,
    cacheStorage,
  };
};

describe('MessagingMessageListFetchService UID checkpoint', () => {
  it.each(['completed', 'pending'] as MessageBatchImportResult[])(
    'commits the cursor after a %s import',
    async (importResult) => {
      const { service, messagingCursorService, messagingMessagesImportService } =
        buildService({ importResult });

      await service.processMessageListFetch(buildMessageChannel(), workspaceId);

      expect(
        messagingMessagesImportService.processMessageBatchImport,
      ).toHaveBeenCalledTimes(1);
      expect(messagingCursorService.updateCursor).toHaveBeenCalledWith(
        expect.objectContaining({ id: messageChannelId }),
        nextSyncCursor,
        workspaceId,
        folderId,
      );
      expect(
        messagingCursorService.updateCursor.mock.invocationCallOrder[0],
      ).toBeGreaterThan(
        messagingMessagesImportService.processMessageBatchImport.mock
          .invocationCallOrder[0],
      );
    },
  );

  it('does not commit the cursor when the import fails', async () => {
    const { service, messagingCursorService } = buildService({
      importResult: 'failed',
    });

    await service.processMessageListFetch(buildMessageChannel(), workspaceId);

    expect(messagingCursorService.updateCursor).not.toHaveBeenCalled();
  });

  it('commits the cursor when there is nothing new to import', async () => {
    const { service, messagingCursorService, messagingMessagesImportService } =
      buildService({
        messageLists: [
          {
            messageExternalIds: [],
            messageExternalIdsToDelete: [],
            nextSyncCursor,
            previousSyncCursor: '{"highestUid":739,"uidValidity":1}',
            folderId,
          },
        ],
      });

    await service.processMessageListFetch(buildMessageChannel(), workspaceId);

    expect(
      messagingMessagesImportService.processMessageBatchImport,
    ).not.toHaveBeenCalled();
    expect(messagingCursorService.updateCursor).toHaveBeenCalledWith(
      expect.objectContaining({ id: messageChannelId }),
      nextSyncCursor,
      workspaceId,
      folderId,
    );
  });
});
