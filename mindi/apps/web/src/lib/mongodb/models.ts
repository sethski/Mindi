// =============================================================================
// MINDI — MongoDB Models (Mongoose)
// Definitions for BrainNode, IngestJob, and NodeVersion.
// =============================================================================

import mongoose, { Schema, Document, model, models } from 'mongoose';

// --- BrainNode ---
export interface IBrainNode extends Document {
  userId: string;
  region: string;
  title: string;
  content: string;
  isEncrypted: boolean;
  version: number;
  isArchived: boolean;
  confidence: number;
  tags: string[];
  sourceRef: {
    type: 'upload' | 'manual' | 'connector';
    fileName?: string;
    paragraph?: number;
    url?: string;
  };
  relatedNodeIds: string[];
  contradictionFlag: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const BrainNodeSchema = new Schema<IBrainNode>({
  userId:           { type: String, required: true, index: true },
  region:           { type: String, required: true, index: true },
  title:            { type: String, required: true },
  content:          { type: String, required: true },
  isEncrypted:      { type: Boolean, default: false },
  version:          { type: Number, default: 1 },
  isArchived:       { type: Boolean, default: false, index: true },
  confidence:       { type: Number, default: 1.0 },
  tags:             { type: [String], default: [] },
  sourceRef: {
    type:           { type: String, enum: ['upload', 'manual', 'connector'], default: 'manual' },
    fileName:       String,
    paragraph:      Number,
    url:            String,
  },
  relatedNodeIds:   { type: [String], default: [] },
  contradictionFlag: { type: Boolean, default: false },
}, { timestamps: true });

// --- IngestJob ---
export interface IIngestJob extends Document {
  userId: string;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  status: 'queued' | 'chunking' | 'embedding' | 'fingerprinting' | 'complete' | 'failed';
  progress: number;
  piiRedacted: boolean;
  error?: string;
  nodesCreated?: number;
  completedAt?: Date;
  createdAt: Date;
}

const IngestJobSchema = new Schema<IIngestJob>({
  userId:       { type: String, required: true, index: true },
  fileName:     String,
  fileType:     String,
  fileSize:     Number,
  status:       { type: String, enum: ['queued', 'chunking', 'embedding', 'fingerprinting', 'complete', 'failed'], default: 'queued' },
  progress:     { type: Number, default: 0 },
  piiRedacted:  { type: Boolean, default: false },
  error:        String,
  nodesCreated: Number,
  completedAt:  Date,
}, { timestamps: true });

// --- NodeVersion ---
export interface INodeVersion extends Document {
  nodeId: string;
  userId: string;
  version: number;
  content: string;
  isEncrypted: boolean;
  reason: string;
  createdAt: Date;
}

const NodeVersionSchema = new Schema<INodeVersion>({
  nodeId:       { type: String, required: true, index: true },
  userId:       { type: String, required: true, index: true },
  version:      { type: Number, required: true },
  content:      { type: String, required: true },
  isEncrypted:  { type: Boolean, default: false },
  reason:       { type: String, default: 'update' },
}, { timestamps: true });

// Export Models (with hot-reload safety)
export const BrainNodeModel   = models.BrainNode   || model<IBrainNode>('BrainNode', BrainNodeSchema);
export const IngestJobModel   = models.IngestJob   || model<IIngestJob>('IngestJob', IngestJobSchema);
export const NodeVersionModel = models.NodeVersion || model<INodeVersion>('NodeVersion', NodeVersionSchema);
