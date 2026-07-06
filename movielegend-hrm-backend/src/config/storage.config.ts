import { registerAs } from '@nestjs/config';

export default registerAs('storage', () => ({
  provider: process.env.STORAGE_PROVIDER ?? 'local',
  localRoot: process.env.LOCAL_STORAGE_ROOT ?? 'uploads',
  publicBaseUrl: process.env.STORAGE_PUBLIC_BASE_URL ?? '',
}));
