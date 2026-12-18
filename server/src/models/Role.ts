import mongoose, { Schema, Document } from 'mongoose';

export interface IRole extends Document {
  name: string;
  description?: string;
  permissions: string[];
  /**
   * Which leads people with this role see (services/leadAccess.ts). Unset or 'default' = as before:
   * all leads with Full Lead Management, the team's with Assign Leads, otherwise their own.
   * 'campaigns' = only leads from these campaigns (and leads they created or were given), whatever
   * permissions are ticked — for an outside agency.
   */
  leadAccess?: LeadAccessSetting;
  tenantId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type LeadAccessMode = 'default' | 'all' | 'team' | 'own' | 'campaigns';
export interface LeadAccessSetting { mode: LeadAccessMode; campaigns?: { key: string; name: string }[]; prefixes?: string[] }

/** Shared with User.leadCampaigns: campaigns picked by key (Meta id, or "name:<name>") and name prefixes. */
export const LeadAccessSchema = new Schema({
  mode: { type: String, enum: ['default', 'all', 'team', 'own', 'campaigns'], default: 'default' },
  campaigns: { type: [new Schema({ key: { type: String, trim: true, maxlength: 300 }, name: { type: String, trim: true, maxlength: 300 } }, { _id: false })], default: [] },
  prefixes: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
}, { _id: false });

const RoleSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      trim: true
    },
    permissions: [{
      type: String
    }],
    leadAccess: { type: LeadAccessSchema, default: undefined },
    tenantId: { 
      type: mongoose.Types.ObjectId, 
      ref: 'Tenant' 
    }
  },
  { timestamps: true }
);

export default mongoose.model<IRole>('Role', RoleSchema);