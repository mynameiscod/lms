import { LibModule } from '../types';
import { htmlCssA } from './m01HtmlCssA';
import { htmlCssB } from './m01HtmlCssB';
import { htmlCssC } from './m01HtmlCssC';

export const htmlCss: LibModule = {
  code: 'HTML_CSS',
  title: 'HTML & CSS',
  description: 'Structure pages with HTML and style them with CSS: the box model, selectors, Flexbox, Grid, positioning, media queries and Bootstrap.',
  topics: [...htmlCssA, ...htmlCssB, ...htmlCssC],
};
