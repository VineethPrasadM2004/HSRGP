import crypto from 'crypto';
import type { EntityType, ReportMode } from '../types';

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function checksumPeriodic(
  templateId: string,
  entityType: EntityType,
  entityId: string,
  reportPeriod: string
): string {
  return sha256(`${templateId}|${entityType}|${entityId}|${reportPeriod}`);
}

export function checksumLive(
  templateId: string,
  entityType: EntityType,
  entityId: string,
  dataLastModified: string
): string {
  return sha256(`${templateId}|${entityType}|${entityId}|${dataLastModified}`);
}

