import mongoose, { Schema, Document } from 'mongoose';

/**
 * What a counsellor can send a lead in one click (2026-12-08, services/leadResourceService.ts):
 * PDFs (placement showcase…), the office location and social links. Course brochures are not kept
 * here: they come from Website Content → Courses, so there is one place to change a brochure.
 */
/** 'demo': a demo class slot — a daily time and its Meet / Zoom link (2026-12-12). */
export type ResourceKind = 'pdf' | 'link' | 'location' | 'demo';

export interface IResourceItem {
  key: string;            // 'placement', 'instagram', 'location', or 'custom_ab12'
  kind: ResourceKind;
  label: string;          // "Placement showcase", "Instagram"
  url: string;            // the PDF's public link, the profile link, or the map link
  fileName?: string;      // a PDF's name as the lead sees it
  address?: string;       // location only
  time?: string;          // demo only: "15:00" (24-hour, IST)
  icon?: string;          // bootstrap icon name
  enabled: boolean;
}

export interface ILeadResourceSettings extends Document {
  tenantId: mongoose.Types.ObjectId;
  items: IResourceItem[];
  /** Offer each course's brochure (Website Content → Courses). */
  brochures: boolean;
  updatedBy?: mongoose.Types.ObjectId;
  updatedAt: Date;
}

const ItemSchema = new Schema<IResourceItem>({
  key: { type: String, required: true, trim: true, maxlength: 40 },
  kind: { type: String, enum: ['pdf', 'link', 'location', 'demo'], required: true },
  label: { type: String, required: true, trim: true, maxlength: 60 },
  url: { type: String, trim: true, maxlength: 600, default: '' },
  fileName: { type: String, trim: true, maxlength: 120 },
  address: { type: String, trim: true, maxlength: 300 },
  time: { type: String, trim: true, maxlength: 5 },
  icon: { type: String, trim: true, maxlength: 40 },
  enabled: { type: Boolean, default: true },
}, { _id: false });

const LeadResourceSettingsSchema = new Schema<ILeadResourceSettings>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  items: { type: [ItemSchema], default: [] },
  brochures: { type: Boolean, default: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export const LeadResourceSettings = mongoose.model<ILeadResourceSettings>('LeadResourceSettings', LeadResourceSettingsSchema);
