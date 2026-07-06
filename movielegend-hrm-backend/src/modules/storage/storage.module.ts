import { Module } from '@nestjs/common';
import { LocalStorageService } from './storage.service';

@Module({
  providers: [{ provide: 'StorageService', useClass: LocalStorageService }],
  exports: ['StorageService'],
})
export class StorageModule {}
