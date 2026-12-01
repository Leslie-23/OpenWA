import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsUrl,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { AutoReplyMatchType } from '../entities/auto-reply-rule.entity';
import { isValidTimezone } from '../auto-reply.matcher';

const REPLY_MAX_LENGTH = 4096;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

@ValidatorConstraint({ name: 'ianaTimezone' })
class IanaTimezoneConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isValidTimezone(value);
  }
  defaultMessage(): string {
    return 'timezone must be a valid IANA timezone, e.g. "Africa/Accra"';
  }
}

export class CreateAutoReplyRuleDto {
  @ApiProperty({ example: 'Price list', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ enum: AutoReplyMatchType, default: AutoReplyMatchType.CONTAINS })
  @IsOptional()
  @IsEnum(AutoReplyMatchType)
  matchType?: AutoReplyMatchType;

  @ApiProperty({
    example: ['price', 'how much', 'cost'],
    description: 'Case-insensitive keywords; any one triggers the rule',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(200, { each: true })
  keywords: string[];

  @ApiProperty({ example: 'Hi {{name}}! Our price list: ...', description: 'Supports {{name}} and {{phone}}' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(REPLY_MAX_LENGTH)
  reply: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ default: 100, description: 'Lower runs first; first matching rule wins' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  priority?: number;
}

export class UpdateAutoReplyRuleDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ enum: AutoReplyMatchType })
  @IsOptional()
  @IsEnum(AutoReplyMatchType)
  matchType?: AutoReplyMatchType;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(200, { each: true })
  keywords?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(REPLY_MAX_LENGTH)
  reply?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  priority?: number;
}

export class DayHoursDto {
  @ApiProperty()
  @IsBoolean()
  open: boolean;

  @ApiProperty({ example: '09:00' })
  @Matches(HHMM, { message: 'start must be HH:mm' })
  start: string;

  @ApiProperty({ example: '17:00' })
  @Matches(HHMM, { message: 'end must be HH:mm' })
  end: string;
}

export class UpdateAutoReplySettingsDto {
  @ApiPropertyOptional({ description: 'Master switch for all auto-replies on this session' })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  welcomeEnabled?: boolean;

  @ApiPropertyOptional({ nullable: true, example: 'Welcome to our shop, {{name}}! Reply PRICE for our price list.' })
  @IsOptional()
  @IsString()
  @MaxLength(REPLY_MAX_LENGTH)
  welcomeMessage?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  awayEnabled?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    example: "Thanks for your message! We're closed now and will reply when we open.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(REPLY_MAX_LENGTH)
  awayMessage?: string | null;

  @ApiPropertyOptional({ description: 'Minutes before the same chat can get another away message', default: 240 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10080)
  awayCooldownMinutes?: number;

  @ApiPropertyOptional({ example: 'Africa/Accra' })
  @IsOptional()
  @Validate(IanaTimezoneConstraint)
  timezone?: string;

  @ApiPropertyOptional({ type: [DayHoursDto], description: '7 entries, Sunday first' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => DayHoursDto)
  businessHours?: DayHoursDto[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  ignoreGroups?: boolean;

  @ApiPropertyOptional({ description: 'Answer unmatched messages with AI (Groq)' })
  @IsOptional()
  @IsBoolean()
  aiEnabled?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Facts the AI may use: location, delivery, payment, warranty...',
  })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  businessInfo?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'https://cp-online-zzox.vercel.app/api/products' })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  @MaxLength(500)
  catalogUrl?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'https://captivatinghometrade.com/products/' })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  @MaxLength(500)
  productLinkBase?: string | null;
}

export class TestAutoReplyDto {
  @ApiProperty({ example: 'how much is delivery?' })
  @IsString()
  @MaxLength(REPLY_MAX_LENGTH)
  text: string;
}

export class TestAutoReplyResultDto {
  @ApiPropertyOptional({ nullable: true })
  ruleId: string | null;

  @ApiPropertyOptional({ nullable: true })
  ruleName: string | null;

  @ApiPropertyOptional({ nullable: true })
  reply: string | null;

  @ApiProperty({ description: 'Whether the business is open right now, per configured hours' })
  isOpen: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'What the AI would answer (only when no rule matched)' })
  aiReply: string | null;

  @ApiProperty({ description: 'Whether the AI would hand this chat to a human' })
  aiHandoff: boolean;

  @ApiPropertyOptional({ nullable: true })
  aiError: string | null;
}
