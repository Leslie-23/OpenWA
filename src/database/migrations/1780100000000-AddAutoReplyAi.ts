import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** Adds the AI-fallback columns to auto_reply_settings. Idempotent. */
export class AddAutoReplyAi1780100000000 implements MigrationInterface {
  name = 'AddAutoReplyAi1780100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const columns = [
      new TableColumn({ name: 'aiEnabled', type: 'boolean', isNullable: false, default: false }),
      new TableColumn({ name: 'businessInfo', type: 'text', isNullable: true }),
      new TableColumn({ name: 'catalogUrl', type: 'varchar', length: '500', isNullable: true }),
      new TableColumn({ name: 'productLinkBase', type: 'varchar', length: '500', isNullable: true }),
    ];
    for (const column of columns) {
      if (!(await queryRunner.hasColumn('auto_reply_settings', column.name))) {
        await queryRunner.addColumn('auto_reply_settings', column);
      }
    }
    if (!(await queryRunner.hasColumn('auto_reply_contacts', 'aiPausedUntil'))) {
      const pg = queryRunner.connection.options.type === 'postgres';
      await queryRunner.addColumn(
        'auto_reply_contacts',
        new TableColumn({ name: 'aiPausedUntil', type: pg ? 'timestamp' : 'text', isNullable: true }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('auto_reply_contacts', 'aiPausedUntil')) {
      await queryRunner.dropColumn('auto_reply_contacts', 'aiPausedUntil');
    }
    for (const name of ['productLinkBase', 'catalogUrl', 'businessInfo', 'aiEnabled']) {
      if (await queryRunner.hasColumn('auto_reply_settings', name)) {
        await queryRunner.dropColumn('auto_reply_settings', name);
      }
    }
  }
}
