import { PartyRef } from '../tenancy/tenant.models';

/**
 * Mirror of `TicketEdgeDto` (Torii.Api.Dtos): the source party may send tickets to the target
 * party. `isCrossTenant`: the parties belong to two organizations (managed by the platform).
 */
export interface TicketEdge {
  id: number;
  source: PartyRef;
  target: PartyRef;
  isCrossTenant: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
}
