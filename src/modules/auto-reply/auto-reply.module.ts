import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MessageModule } from '../message/message.module';
import { Message } from '../message/entities/message.entity';
import { AutoReplyRule, AutoReplySettings, AutoReplyContact } from './entities';
import { AutoReplyService } from './auto-reply.service';
import { AutoReplyController } from './auto-reply.controller';
import { AutoReplyAiService } from './auto-reply.ai';

@Module({
  imports: [
    TypeOrmModule.forFeature([AutoReplyRule, AutoReplySettings, AutoReplyContact, Message], 'data'),
    MessageModule,
  ],
  controllers: [AutoReplyController],
  providers: [AutoReplyService, AutoReplyAiService],
  exports: [AutoReplyService],
})
export class AutoReplyModule {}
