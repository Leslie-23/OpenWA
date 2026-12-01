import { Entity, Column, PrimaryGeneratedColumn, Index } from 'typeorm';
import { DateTransformer } from '../../../common/transformers/date.transformer';
import { dateColumnType } from '../../../common/utils/column-types';

/**
 * Per-chat auto-reply bookkeeping: whether the contact has been welcomed and
 * when they last got an away message (for the cooldown). A row is created the
 * first time auto-reply sees a chat; contacts that already have message history
 * from before auto-reply was enabled are recorded without being welcomed.
 */
@Entity('auto_reply_contacts')
@Index(['sessionId', 'chatId'], { unique: true })
export class AutoReplyContact {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  sessionId: string;

  @Column({ type: 'varchar', length: 128 })
  chatId: string;

  @Column({ type: dateColumnType(), transformer: DateTransformer })
  firstSeenAt: Date;

  @Column({ type: dateColumnType(), nullable: true, transformer: DateTransformer })
  lastAwayAt: Date | null;

  /** Set when the AI hands the chat to a human; the AI stays quiet in this chat until then. */
  @Column({ type: dateColumnType(), nullable: true, transformer: DateTransformer })
  aiPausedUntil: Date | null;
}
