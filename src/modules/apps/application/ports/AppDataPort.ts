import type { Result } from 'neverthrow';
import type { SourceError } from '../../../../shared/errors.ts';
import type { AppDataSet } from '../../domain/entities/AppData.ts';

export interface AppDataPort {
    /** One page (0-based) of a set, APP_DATA_PAGE rows at most. */
    page(set: AppDataSet, companyRuc: string, page: number): Promise<Result<unknown[], SourceError>>;
}

export interface TokenVerifier {
    /** Whether the token is one of the app's (compared by hash, in constant time). */
    accepts(app: string, token: string): boolean;
}
