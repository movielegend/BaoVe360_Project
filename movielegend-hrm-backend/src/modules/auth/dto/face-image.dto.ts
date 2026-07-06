import { ApiProperty } from '@nestjs/swagger';
import { FacePoseType } from '@prisma/client';
import { IsEnum, IsString, IsUrl } from 'class-validator';

export class FaceImageDto {
  @ApiProperty({ enum: FacePoseType })
  @IsEnum(FacePoseType)
  poseType: FacePoseType;

  @ApiProperty({ example: 'https://example.com/front.jpg' })
  @IsString()
  @IsUrl({ require_tld: false })
  imageUrl: string;
}
