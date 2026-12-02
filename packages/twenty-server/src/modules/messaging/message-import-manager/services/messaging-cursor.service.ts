import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Repository } from 'typeorm';

import { MessageFolderEntity } from 'src/engine/metadata-modules/message-folder/entities/message-folder.entity';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { buildSystemAuthContext } from 'src/engine/twenty-orm/utils/build-system-auth-context.util';
import { MessageChannelEntity } from 'src/engine/metadata-modules/message-channel/entities/message-channel.entity';
import { isSyncCursorNewer } from 'src/modules/messaging/message-import-manager/utils/is-sync-cursor-newer.util';

@Injectable()
export class MessagingCursorService {
  constructor(
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    @InjectRepository(MessageChannelEntity)
    private readonly messageChannelRepository: Repository<MessageChannelEntity>,
  ) {}

  public async updateCursor(
    messageChannel: MessageChannelEntity,
    nextSyncCursor: string,
    workspaceId: string,
    folderId?: string,
  ) {
    const authContext = buildSystemAuthContext(workspaceId);

    await this.workspaceOrmManager.executeInWorkspaceContext(
      async () => {
        await this.messageChannelRepository.manager.transaction(
          async (manager) => {
            const messageChannelReset = {
              throttleFailureCount: 0,
              throttleRetryAfter: null,
              syncStageStartedAt: null,
            };

            if (folderId) {
              await manager.update(
                MessageFolderEntity,
                {
                  id: folderId,
                  workspaceId,
                  messageChannelId: messageChannel.id,
                },
                { syncCursor: nextSyncCursor },
              );
              await manager.update(
                MessageChannelEntity,
                { id: messageChannel.id, workspaceId },
                messageChannelReset,
              );
            } else {
              await manager.update(
                MessageChannelEntity,
                { id: messageChannel.id, workspaceId },
                {
                  ...messageChannelReset,
                  syncCursor: isSyncCursorNewer(
                    nextSyncCursor,
                    messageChannel.syncCursor,
                  )
                    ? nextSyncCursor
                    : messageChannel.syncCursor,
                },
              );
            }
          },
        );
      },
      authContext,
      { lite: true },
    );
  }
}
