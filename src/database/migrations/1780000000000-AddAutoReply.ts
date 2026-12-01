import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Creates the auto-reply tables: keyword rules, per-session settings
 * (welcome / away message / business hours) and per-chat bookkeeping.
 * All rows cascade-delete with their session.
 *
 * Hand-authored because `synchronize` is disabled for the `data` connection on
 * PostgreSQL (and may be disabled on SQLite via DATABASE_SYNCHRONIZE=false).
 */
export class AddAutoReply1780000000000 implements MigrationInterface {
  name = 'AddAutoReply1780000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const pg = queryRunner.connection.options.type === 'postgres';
    const json = pg ? 'jsonb' : 'text';
    const ts = pg ? 'timestamp' : 'text';
    const now = pg ? 'NOW()' : "(datetime('now'))";
    const createdTs = pg ? 'timestamp' : 'datetime';
    const uuidDefault = pg ? ' DEFAULT gen_random_uuid()::varchar' : '';
    const fk = (table: string) =>
      `CONSTRAINT "FK_${table}_sessionId" FOREIGN KEY ("sessionId") REFERENCES "sessions" ("id") ON DELETE CASCADE ON UPDATE NO ACTION`;

    if (!(await queryRunner.hasTable('auto_reply_rules'))) {
      await queryRunner.query(
        `CREATE TABLE "auto_reply_rules" ("id" varchar PRIMARY KEY NOT NULL${uuidDefault}, "sessionId" varchar NOT NULL, "name" varchar(100) NOT NULL, "matchType" varchar(20) NOT NULL DEFAULT 'contains', "keywords" ${json} NOT NULL, "reply" text NOT NULL, "enabled" boolean NOT NULL DEFAULT true, "priority" integer NOT NULL DEFAULT 100, "createdAt" ${createdTs} NOT NULL DEFAULT ${now}, "updatedAt" ${createdTs} NOT NULL DEFAULT ${now}, ${fk('auto_reply_rules')})`,
      );
      await queryRunner.query(`CREATE INDEX "IDX_auto_reply_rules_sessionId" ON "auto_reply_rules" ("sessionId")`);
    }

    if (!(await queryRunner.hasTable('auto_reply_settings'))) {
      await queryRunner.query(
        `CREATE TABLE "auto_reply_settings" ("sessionId" varchar PRIMARY KEY NOT NULL, "enabled" boolean NOT NULL DEFAULT false, "welcomeEnabled" boolean NOT NULL DEFAULT false, "welcomeMessage" text, "awayEnabled" boolean NOT NULL DEFAULT false, "awayMessage" text, "awayCooldownMinutes" integer NOT NULL DEFAULT 240, "timezone" varchar(64) NOT NULL DEFAULT 'UTC', "businessHours" ${json} NOT NULL, "ignoreGroups" boolean NOT NULL DEFAULT true, "createdAt" ${createdTs} NOT NULL DEFAULT ${now}, "updatedAt" ${createdTs} NOT NULL DEFAULT ${now}, ${fk('auto_reply_settings')})`,
      );
    }

    if (!(await queryRunner.hasTable('auto_reply_contacts'))) {
      await queryRunner.query(
        `CREATE TABLE "auto_reply_contacts" ("id" varchar PRIMARY KEY NOT NULL${uuidDefault}, "sessionId" varchar NOT NULL, "chatId" varchar(128) NOT NULL, "firstSeenAt" ${ts} NOT NULL, "lastAwayAt" ${ts})`,
      );
      await queryRunner.query(
        `CREATE UNIQUE INDEX "IDX_auto_reply_contacts_session_chat" ON "auto_reply_contacts" ("sessionId", "chatId")`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_auto_reply_contacts_session_chat"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auto_reply_contacts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auto_reply_settings"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_auto_reply_rules_sessionId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auto_reply_rules"`);
  }
}
