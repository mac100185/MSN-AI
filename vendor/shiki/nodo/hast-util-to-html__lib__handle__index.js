/**
 * @import {Nodes, Parents} from 'hast'
 * @import {State} from '../index.js'
 */

import {zwitch} from './zwitch__index.js'
import {comment} from './hast-util-to-html__lib__handle__comment.js'
import {doctype} from './hast-util-to-html__lib__handle__doctype.js'
import {element} from './hast-util-to-html__lib__handle__element.js'
import {raw} from './hast-util-to-html__lib__handle__raw.js'
import {root} from './hast-util-to-html__lib__handle__root.js'
import {text} from './hast-util-to-html__lib__handle__text.js'

/**
 * @type {(node: Nodes, index: number | undefined, parent: Parents | undefined, state: State) => string}
 */
export const handle = zwitch('type', {
  invalid,
  unknown,
  handlers: {comment, doctype, element, raw, root, text}
})

/**
 * Fail when a non-node is found in the tree.
 *
 * @param {unknown} node
 *   Unknown value.
 * @returns {never}
 *   Never.
 */
function invalid(node) {
  throw new Error('Expected node, not `' + node + '`')
}

/**
 * Fail when a node with an unknown type is found in the tree.
 *
 * @param {unknown} node_
 *   Unknown node.
 * @returns {never}
 *   Never.
 */
function unknown(node_) {
  // `type` is guaranteed by runtime JS.
  const node = /** @type {Nodes} */ (node_)
  throw new Error('Cannot compile unknown node `' + node.type + '`')
}
