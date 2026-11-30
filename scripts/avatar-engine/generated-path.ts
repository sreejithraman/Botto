// A distinct ES module instance owns the trusted engine-output limits. Validation
// continues importing upstream/path.js without this query suffix.
import { parsePath, PATH_LIMITS } from './upstream/path.js?generated';
PATH_LIMITS.maxChars = Infinity;
PATH_LIMITS.maxSegments = Infinity;
PATH_LIMITS.maxSubpaths = Infinity;

export function generatedPath(d: string) {
  return parsePath(d, false);
}
