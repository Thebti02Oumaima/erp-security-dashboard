/**
 * Faux client Prisma : chaque méthode de chaque modèle est un jest.fn().
 * Usage (dans un fichier de test) :
 *   jest.mock('@/lib/prisma', () => ({ prisma: jest.requireActual('../helpers/prisma-mock').createPrismaMock() }));
 */
const MODELS = [
  'user', 'role', 'otpCode', 'log', 'alert', 'aIAnalysis',
  'auditTrail', 'systemSetting', 'anomalyScore',
] as const;

const METHODS = [
  'findUnique', 'findFirst', 'findMany', 'create', 'createMany',
  'update', 'upsert', 'delete', 'deleteMany', 'count',
] as const;

type ModelMock = Record<(typeof METHODS)[number], jest.Mock>;

export type PrismaMock = Record<(typeof MODELS)[number], ModelMock> & {
  $queryRaw: jest.Mock;
  $transaction: jest.Mock;
};

export function createPrismaMock(): PrismaMock {
  const mock = {} as PrismaMock;
  for (const model of MODELS) {
    const delegate = {} as ModelMock;
    for (const method of METHODS) delegate[method] = jest.fn();
    mock[model] = delegate;
  }
  mock.$queryRaw = jest.fn();
  // $transaction([...promesses]) ou $transaction(async (tx) => …)
  mock.$transaction = jest.fn(async (arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (tx: PrismaMock) => unknown)(mock),
  );
  return mock;
}

/** Réinitialise toutes les implémentations/appels entre deux tests */
export function resetPrismaMock(mock: PrismaMock): void {
  for (const model of MODELS) {
    for (const method of METHODS) mock[model][method].mockReset();
  }
  mock.$queryRaw.mockReset();
  mock.$transaction.mockClear();
}
