// Composition root of the desktop apps context: «is there an update?» for Carga CONCAR and the
// other desktop apps (InroDatabase/migraciones/008_aplicaciones.sql), and the data they may read with
// their token (padrón, SSCO, SIRE with its OC and its CONCAR lines). Public: the apps have no session.
import 'server-only';
import { COMPANY_RUC } from '../../shared/config/company.ts';
import { checkUpdate, type UpdateOutcome, type UpdateRequest } from './application/checkUpdate.ts';
import { readAppData, type AppDataOutcome, type AppDataRequest } from './application/readAppData.ts';
import { DriveDownloadLinker } from './infrastructure/DriveDownloadLinker.ts';
import { EnvTokenVerifier } from './infrastructure/EnvTokenVerifier.ts';
import { SupabaseAppDataAdapter } from './infrastructure/SupabaseAppDataAdapter.ts';
import { SupabaseReleaseAdapter } from './infrastructure/SupabaseReleaseAdapter.ts';

const port = new SupabaseReleaseAdapter();
const linker = new DriveDownloadLinker();

const data = new SupabaseAppDataAdapter();
const tokens = new EnvTokenVerifier();

export type { AppDataOutcome, AppDataRequest, UpdateOutcome, UpdateRequest };

export const findUpdate = (req: UpdateRequest): Promise<UpdateOutcome> => checkUpdate(port, linker, req);

export const appData = (req: AppDataRequest): Promise<AppDataOutcome> => readAppData(data, tokens, COMPANY_RUC, req);
