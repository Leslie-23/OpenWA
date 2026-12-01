import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Session } from '../../session/entities/session.entity';
import { jsonColumnType } from '../../../common/utils/column-types';

export enum AutoReplyMatchType {
  CONTAINS = 'contains',
  EXACT = 'exact',
  STARTS_WITH = 'startsWith',
  REGEX = 'regex',
}

/**
 * A keyword rule: when an incoming text message matches any of `keywords`
 * (according to `matchType`), `reply` is sent back to the chat.
 * Rules are evaluated in ascending `priority`; the first match wins.
 */
@Entity('auto_reply_rules')
export class AutoReplyRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  sessionId: string;

  @ManyToOne(() => Session, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessionId' })
  session: Session;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 20, default: AutoReplyMatchType.CONTAINS })
  matchType: AutoReplyMatchType;

  @Column({ type: jsonColumnType() })
  keywords: string[];

  @Column({ type: 'text' })
  reply: string;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @Column({ type: 'int', default: 100 })
  priority: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
