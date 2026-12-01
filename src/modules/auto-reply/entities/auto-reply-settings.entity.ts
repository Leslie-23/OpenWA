import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Session } from '../../session/entities/session.entity';
import { jsonColumnType } from '../../../common/utils/column-types';

/** Opening hours for one weekday, as local "HH:mm" strings in the session's timezone. */
export interface DayHours {
  open: boolean;
  start: string;
  end: string;
}

/** Index 0 = Sunday … 6 = Saturday (matches Date#getDay). */
export type BusinessHours = DayHours[];

export const DEFAULT_BUSINESS_HOURS: BusinessHours = [
  { open: false, start: '09:00', end: '17:00' }, // Sun
  { open: true, start: '09:00', end: '17:00' },
  { open: true, start: '09:00', end: '17:00' },
  { open: true, start: '09:00', end: '17:00' },
  { open: true, start: '09:00', end: '17:00' },
  { open: true, start: '09:00', end: '17:00' },
  { open: true, start: '10:00', end: '14:00' }, // Sat
];

/** Per-session auto-reply configuration (one row per session). */
@Entity('auto_reply_settings')
export class AutoReplySettings {
  @PrimaryColumn({ type: 'uuid' })
  sessionId: string;

  @ManyToOne(() => Session, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sessionId' })
  session: Session;

  /** Master switch for every auto-reply on this session. */
  @Column({ type: 'boolean', default: false })
  enabled: boolean;

  @Column({ type: 'boolean', default: false })
  welcomeEnabled: boolean;

  @Column({ type: 'text', nullable: true })
  welcomeMessage: string | null;

  @Column({ type: 'boolean', default: false })
  awayEnabled: boolean;

  @Column({ type: 'text', nullable: true })
  awayMessage: string | null;

  /** Minimum minutes between two away messages to the same chat. */
  @Column({ type: 'int', default: 240 })
  awayCooldownMinutes: number;

  /** IANA timezone used to evaluate business hours, e.g. "Africa/Accra". */
  @Column({ type: 'varchar', length: 64, default: 'UTC' })
  timezone: string;

  @Column({ type: jsonColumnType() })
  businessHours: BusinessHours;

  /** AI fallback: answer messages no keyword rule matched, using businessInfo + the catalog. */
  @Column({ type: 'boolean', default: false })
  aiEnabled: boolean;

  /** Free-text facts the AI may use: location, delivery, payment, warranty, contact, etc. */
  @Column({ type: 'text', nullable: true })
  businessInfo: string | null;

  /** JSON product feed (array of products) the AI reads stock and prices from. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  catalogUrl: string | null;

  /** Prefix for product links; the product slug is appended, e.g. https://shop.com/products/ */
  @Column({ type: 'varchar', length: 500, nullable: true })
  productLinkBase: string | null;

  /** Group chats are skipped unless this is turned off. */
  @Column({ type: 'boolean', default: true })
  ignoreGroups: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
