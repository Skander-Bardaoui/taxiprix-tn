type ErrorConstructor = new (...args: never[]) => Error

type UnknownRecord = Record<string, unknown>

function describe(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function isEqual(actual: unknown, expected: unknown): boolean {
  if (actual === expected) {
    return true
  }
  if (
    typeof actual !== 'object' ||
    actual === null ||
    typeof expected !== 'object' ||
    expected === null
  ) {
    return false
  }

  if (Array.isArray(actual) || Array.isArray(expected)) {
    if (!Array.isArray(actual) || !Array.isArray(expected)) {
      return false
    }
    if (actual.length !== expected.length) {
      return false
    }
    return actual.every((item, index) => isEqual(item, expected[index]))
  }

  const actualRecord = actual as UnknownRecord
  const expectedRecord = expected as UnknownRecord
  const actualKeys = Object.keys(actualRecord)
  const expectedKeys = Object.keys(expectedRecord)
  if (actualKeys.length !== expectedKeys.length) {
    return false
  }
  return actualKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(expectedRecord, key) &&
      isEqual(actualRecord[key], expectedRecord[key]),
  )
}

export function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

export function assertEquals(
  actual: unknown,
  expected: unknown,
  message = 'Values differ',
): void {
  if (!isEqual(actual, expected)) {
    throw new Error(
      `${message}\nExpected: ${describe(expected)}\nActual:   ${describe(actual)}`,
    )
  }
}

export function assertThrows(
  action: () => unknown,
  expectedClass: ErrorConstructor,
  message = 'Expected an error',
): void {
  try {
    action()
  } catch (error) {
    if (!(error instanceof expectedClass)) {
      throw new Error(
        `${message}: expected ${expectedClass.name}, got ${String(error)}`,
      )
    }
    return
  }
  throw new Error(`${message}: nothing was thrown`)
}

export async function assertRejects(
  action: () => Promise<unknown>,
  expectedClass: ErrorConstructor,
  message = 'Expected a rejection',
): Promise<Error> {
  try {
    await action()
  } catch (error) {
    if (!(error instanceof expectedClass)) {
      throw new Error(
        `${message}: expected ${expectedClass.name}, got ${String(error)}`,
      )
    }
    return error
  }
  throw new Error(`${message}: nothing was thrown`)
}
