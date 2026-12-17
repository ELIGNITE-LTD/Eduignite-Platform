import { apiClient } from '../client';
import type { DocumentColors, DocumentStyle, DocumentTypeId } from '@/lib/document-styles';

export interface DocumentTemplateInfo {
  key: string;
  name: string;
  description: string;
  version: number;
}

export interface DocumentLibraryEntry {
  key: DocumentTypeId;
  name: string;
  description: string;
  templates: DocumentTemplateInfo[];
  default_template: string;
  default_colors: DocumentColors;
  color_labels: Partial<Record<keyof DocumentColors, string>>;
  style: DocumentStyle;
  updated_at: string | null;
}

export interface DocumentLibrary {
  education_level: 'basic' | 'secondary' | 'higher';
  documents: DocumentLibraryEntry[];
}

const BASE = '/schools/document-settings/';

/** Document Settings: always the signed-in user's own school (the server never takes a school id). */
export const documentSettingsService = {
  async getLibrary(): Promise<DocumentLibrary> {
    const { data } = await apiClient.get(BASE);
    return data;
  },

  async getStyles(): Promise<Record<string, DocumentStyle>> {
    const { data } = await apiClient.get(`${BASE}styles/`);
    return data?.styles || {};
  },

  async save(type: DocumentTypeId, payload: { template?: string; colors?: Partial<DocumentColors> }): Promise<DocumentStyle> {
    const { data } = await apiClient.put(`${BASE}${type}/`, payload);
    return data;
  },

  async reset(type: DocumentTypeId): Promise<DocumentStyle> {
    const { data } = await apiClient.post(`${BASE}${type}/reset/`);
    return data;
  },
};
