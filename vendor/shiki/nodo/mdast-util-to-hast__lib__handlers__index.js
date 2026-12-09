/**
 * @import {Handlers} from '../state.js'
 */

import {blockquote} from './mdast-util-to-hast__lib__handlers__blockquote.js'
import {hardBreak} from './mdast-util-to-hast__lib__handlers__break.js'
import {code} from './mdast-util-to-hast__lib__handlers__code.js'
import {strikethrough} from './mdast-util-to-hast__lib__handlers__delete.js'
import {emphasis} from './mdast-util-to-hast__lib__handlers__emphasis.js'
import {footnoteReference} from './mdast-util-to-hast__lib__handlers__footnote-reference.js'
import {heading} from './mdast-util-to-hast__lib__handlers__heading.js'
import {html} from './mdast-util-to-hast__lib__handlers__html.js'
import {imageReference} from './mdast-util-to-hast__lib__handlers__image-reference.js'
import {image} from './mdast-util-to-hast__lib__handlers__image.js'
import {inlineCode} from './mdast-util-to-hast__lib__handlers__inline-code.js'
import {linkReference} from './mdast-util-to-hast__lib__handlers__link-reference.js'
import {link} from './mdast-util-to-hast__lib__handlers__link.js'
import {listItem} from './mdast-util-to-hast__lib__handlers__list-item.js'
import {list} from './mdast-util-to-hast__lib__handlers__list.js'
import {paragraph} from './mdast-util-to-hast__lib__handlers__paragraph.js'
import {root} from './mdast-util-to-hast__lib__handlers__root.js'
import {strong} from './mdast-util-to-hast__lib__handlers__strong.js'
import {table} from './mdast-util-to-hast__lib__handlers__table.js'
import {tableRow} from './mdast-util-to-hast__lib__handlers__table-row.js'
import {tableCell} from './mdast-util-to-hast__lib__handlers__table-cell.js'
import {text} from './mdast-util-to-hast__lib__handlers__text.js'
import {thematicBreak} from './mdast-util-to-hast__lib__handlers__thematic-break.js'

/**
 * Default handlers for nodes.
 *
 * @satisfies {Handlers}
 */
export const handlers = {
  blockquote,
  break: hardBreak,
  code,
  delete: strikethrough,
  emphasis,
  footnoteReference,
  heading,
  html,
  imageReference,
  image,
  inlineCode,
  linkReference,
  link,
  listItem,
  list,
  paragraph,
  // @ts-expect-error: root is different, but hard to type.
  root,
  strong,
  table,
  tableCell,
  tableRow,
  text,
  thematicBreak,
  toml: ignore,
  yaml: ignore,
  definition: ignore,
  footnoteDefinition: ignore
}

// Return nothing for nodes that are ignored.
function ignore() {
  return undefined
}
