// Note: types exposed from `index.d.ts`.
import {merge} from './property-information__lib__util__merge.js'
import {aria} from './property-information__lib__aria.js'
import {html as htmlBase} from './property-information__lib__html.js'
import {svg as svgBase} from './property-information__lib__svg.js'
import {xlink} from './property-information__lib__xlink.js'
import {xmlns} from './property-information__lib__xmlns.js'
import {xml} from './property-information__lib__xml.js'

export {hastToReact} from './property-information__lib__hast-to-react.js'

export const html = merge([aria, htmlBase, xlink, xmlns, xml], 'html')

export {find} from './property-information__lib__find.js'
export {normalize} from './property-information__lib__normalize.js'

export const svg = merge([aria, svgBase, xlink, xmlns, xml], 'svg')
