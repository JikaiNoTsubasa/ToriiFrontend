import { Component } from '@angular/core';
import { TicketEdges } from '../settings/edges';
import { PlatformEdgeFormPanel } from './platform-edge-form-panel';

/** Cross-tenant edges of the platform: the tenant edges screen in platform mode. */
@Component({
  selector: 'app-platform-edges',
  imports: [TicketEdges],
  template: `<app-ticket-edges [platform]="true" [formPanel]="formPanel" />`,
})
export class PlatformEdges {
  protected readonly formPanel = PlatformEdgeFormPanel;
}
