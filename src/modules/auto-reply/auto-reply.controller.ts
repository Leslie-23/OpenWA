import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RequireRole } from '../auth/decorators/auth.decorators';
import { ApiKeyRole } from '../auth/entities/api-key.entity';
import { AutoReplyService, AutoReplySettingsView } from './auto-reply.service';
import { AutoReplyRule } from './entities/auto-reply-rule.entity';
import {
  CreateAutoReplyRuleDto,
  TestAutoReplyDto,
  TestAutoReplyResultDto,
  UpdateAutoReplyRuleDto,
  UpdateAutoReplySettingsDto,
} from './dto';

@ApiTags('auto-reply')
@Controller('sessions/:sessionId/auto-reply')
export class AutoReplyController {
  constructor(private readonly autoReplyService: AutoReplyService) {}

  @Get('settings')
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Get auto-reply settings (welcome, away message, business hours)' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  getSettings(@Param('sessionId') sessionId: string): Promise<AutoReplySettingsView> {
    return this.autoReplyService.getSettings(sessionId);
  }

  @Put('settings')
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Update auto-reply settings' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  updateSettings(
    @Param('sessionId') sessionId: string,
    @Body() dto: UpdateAutoReplySettingsDto,
  ): Promise<AutoReplySettingsView> {
    return this.autoReplyService.updateSettings(sessionId, dto);
  }

  @Get('rules')
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'List keyword rules (in evaluation order)' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  findRules(@Param('sessionId') sessionId: string): Promise<AutoReplyRule[]> {
    return this.autoReplyService.findRules(sessionId);
  }

  @Post('rules')
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Create a keyword rule' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  createRule(@Param('sessionId') sessionId: string, @Body() dto: CreateAutoReplyRuleDto): Promise<AutoReplyRule> {
    return this.autoReplyService.createRule(sessionId, dto);
  }

  @Put('rules/:id')
  @RequireRole(ApiKeyRole.OPERATOR)
  @ApiOperation({ summary: 'Update a keyword rule' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  @ApiResponse({ status: 404, description: 'Rule not found' })
  updateRule(
    @Param('sessionId') sessionId: string,
    @Param('id') id: string,
    @Body() dto: UpdateAutoReplyRuleDto,
  ): Promise<AutoReplyRule> {
    return this.autoReplyService.updateRule(sessionId, id, dto);
  }

  @Delete('rules/:id')
  @RequireRole(ApiKeyRole.OPERATOR)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a keyword rule' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiParam({ name: 'id', description: 'Rule ID' })
  deleteRule(@Param('sessionId') sessionId: string, @Param('id') id: string): Promise<void> {
    return this.autoReplyService.deleteRule(sessionId, id);
  }

  @Post('resume-ai')
  @RequireRole(ApiKeyRole.OPERATOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear AI handoff pauses so the AI answers again in all chats of this session' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  resumeAi(@Param('sessionId') sessionId: string): Promise<{ resumed: number }> {
    return this.autoReplyService.resumeAi(sessionId);
  }

  @Post('test')
  @RequireRole(ApiKeyRole.OPERATOR)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dry-run: which keyword rule would answer this text (nothing is sent)' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiResponse({ status: 200, type: TestAutoReplyResultDto })
  test(@Param('sessionId') sessionId: string, @Body() dto: TestAutoReplyDto): Promise<TestAutoReplyResultDto> {
    return this.autoReplyService.test(sessionId, dto.text);
  }
}
