import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IntegrationSetting } from './integration-setting.entity';
import { IntegrationsService } from './integrations.service';
import { HubSpotClient } from './hubspot.client';
import { ApolloClient } from './apollo.client';

/** Global: encrypted integration settings and the HubSpot/Apollo clients. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([IntegrationSetting])],
  providers: [IntegrationsService, HubSpotClient, ApolloClient],
  exports: [IntegrationsService, HubSpotClient, ApolloClient],
})
export class IntegrationsCoreModule {}
