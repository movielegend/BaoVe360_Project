import { registerAs } from '@nestjs/config';

export default registerAs('notification', () => ({
  socketEnabled: process.env.SOCKET_ENABLED !== 'false',
}));
