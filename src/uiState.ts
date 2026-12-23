/** Otvoreni tabovi po ekranima; na jednom mjestu da ih navigacija (navHistory.ts) može pamtiti bez kružnih uvoza. */
import { signal } from '@preact/signals';

export type ToolId = 'kazne' | 'zapisnik' | 'rokovi' | 'registar' | 'liste';
export const toolTab = signal<ToolId>('kazne');

export type OfficeTab = 'pregled' | 'djelovodnik' | 'predlosci' | 'pitanja' | 'propisi';
export const officeTab = signal<OfficeTab>('pregled');

export type SettingsTab = 'app' | 'ai' | 'look';
export const settingsTab = signal<SettingsTab>('app');
