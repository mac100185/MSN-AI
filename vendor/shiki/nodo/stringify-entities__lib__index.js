/**
 * @import {LightOptions} from './core.js'
 * @import {FormatSmartOptions} from './util/format-smart.js'
 */

/**
 * @typedef {LightOptions & FormatSmartOptions} Options
 *   Configuration for `stringifyEntities`.
 *
 *   Includes the fields of `LightOptions`.
 */

import {core} from './stringify-entities__lib__core.js'
import {formatSmart} from './stringify-entities__lib__util__format-smart.js'
import {formatBasic} from './stringify-entities__lib__util__format-basic.js'

/**
 * Encode special characters in `value`.
 *
 * @param {string} value
 *   Value to encode.
 * @param {Options | null | undefined} [options]
 *   Configuration.
 * @returns {string}
 *   Encoded value.
 */
export function stringifyEntities(value, options) {
  return core(value, Object.assign({format: formatSmart}, options))
}

/**
 * Encode special characters in `value` as hexadecimal character references.
 *
 * @param {string} value
 *   Value to encode.
 * @param {LightOptions | null | undefined} [options]
 *   Configuration.
 * @returns {string}
 *   Encoded value.
 */
export function stringifyEntitiesLight(value, options) {
  return core(value, Object.assign({format: formatBasic}, options))
}
