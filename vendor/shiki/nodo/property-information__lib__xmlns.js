import {create} from './property-information__lib__util__create.js'
import {caseInsensitiveTransform} from './property-information__lib__util__case-insensitive-transform.js'

export const xmlns = create({
  attributes: {xmlnsxlink: 'xmlns:xlink'},
  properties: {xmlnsXLink: null, xmlns: null},
  space: 'xmlns',
  transform: caseInsensitiveTransform
})
