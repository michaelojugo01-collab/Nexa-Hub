import { ImportReport } from '@/features/imports/ImportReport';
import { ImportStatusScreen } from '@/features/imports/ImportStatusScreen';

export default function ImportStatusRoute() {
  return <ImportStatusScreen report={(imp) => <ImportReport imp={imp} />} />;
}
