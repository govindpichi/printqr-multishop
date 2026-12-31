export interface PageHeaderMark {
  pageNumber: number;
  position: 'top-center';
  fontSizePx: number;
  watermarkEnabled: false;
}

export function createPageHeaderMark(pageNumber: number): PageHeaderMark {
  return {
    pageNumber,
    position: 'top-center',
    fontSizePx: 10,
    watermarkEnabled: false,
  };
}
