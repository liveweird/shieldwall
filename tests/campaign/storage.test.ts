import { afterEach, describe, expect, it, vi } from 'vitest';
import { CampaignStorageError, readCampaign } from '../../src/campaign/storage.js';

describe('campaign storage availability', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports an asynchronous storage error when IndexedDB is unavailable', async () => {
    await expect(readCampaign()).rejects.toBeInstanceOf(CampaignStorageError);
  });

  it('normalizes synchronous native open failures into storage errors', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    await expect(readCampaign()).rejects.toBeInstanceOf(CampaignStorageError);
  });
});
