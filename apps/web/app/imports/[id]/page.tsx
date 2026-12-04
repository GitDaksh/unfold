import ImportView from "../../../features/imports/import-view";
export default async function ImportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ImportView id={id} />;
}
