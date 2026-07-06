import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FacePoseType, Gender } from '@prisma/client';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { FaceImageDto } from './face-image.dto';

export class RegisterDto {
  @ApiProperty({ example: 'Nguyen Van A' })
  @IsString()
  fullName: string;

  @ApiProperty({ example: '0900000001' })
  @IsString()
  phone: string;

  @ApiPropertyOptional({ example: 'employee@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  password: string;

  @ApiProperty({ example: '001201000001' })
  @IsString()
  idCardNumber: string;

  @ApiPropertyOptional({ example: '1998-01-01' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: Gender })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiProperty()
  @IsString()
  requestedDepartmentId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatar?: string;

  @ApiProperty({
    type: [FaceImageDto],
    example: [
      { poseType: FacePoseType.FRONT, imageUrl: 'https://example.com/front.jpg' },
      { poseType: FacePoseType.LEFT, imageUrl: 'https://example.com/left.jpg' },
      { poseType: FacePoseType.RIGHT, imageUrl: 'https://example.com/right.jpg' },
    ],
  })
  @IsArray()
  @ArrayMinSize(3)
  @ValidateNested({ each: true })
  @Type(() => FaceImageDto)
  faceImages: FaceImageDto[];
}
