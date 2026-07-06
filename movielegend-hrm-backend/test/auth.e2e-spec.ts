import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';

describe('Auth routes (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            register: jest.fn().mockResolvedValue({ id: 'u1', userCode: 'NV000001', approvalStatus: 'PENDING' }),
            login: jest.fn().mockRejectedValue({ getStatus: () => 403, getResponse: () => ({ code: 'ACCOUNT_PENDING_APPROVAL', message: 'Tai khoan dang cho duyet' }) }),
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('register accepts required face poses', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Nguyen Van A',
        phone: '0900000001',
        password: 'password123',
        idCardNumber: '001201000001',
        requestedDepartmentId: 'department',
        faceImages: [
          { poseType: 'FRONT', imageUrl: 'https://example.com/front.jpg' },
          { poseType: 'LEFT', imageUrl: 'https://example.com/left.jpg' },
          { poseType: 'RIGHT', imageUrl: 'https://example.com/right.jpg' },
        ],
      })
      .expect(201);
  });

  it('rejects missing FRONT image at DTO/service boundary', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Nguyen Van A',
        phone: '0900000001',
        password: 'password123',
        idCardNumber: '001201000001',
        requestedDepartmentId: 'department',
        faceImages: [
          { poseType: 'LEFT', imageUrl: 'https://example.com/left.jpg' },
          { poseType: 'RIGHT', imageUrl: 'https://example.com/right.jpg' },
        ],
      })
      .expect(400);
  });
});
