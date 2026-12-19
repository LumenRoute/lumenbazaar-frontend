import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { ResourceDetailPage as ResourceDetailClientPage } from "@/components/resources/resource-detail-page";
import {
  buildResourceMetadata,
  loadPublicResourceForMetadata
} from "@/services/resource-detail";

type ResourceRouteProps = {
  params: Promise<{ resourceId: string }>;
};

export async function generateMetadata({ params }: ResourceRouteProps): Promise<Metadata> {
  const { resourceId } = await params;
  const resource = await loadPublicResourceForMetadata(resourceId);

  return buildResourceMetadata({ resource, resourceId });
}

export default async function ResourceDetailRoute({ params }: ResourceRouteProps) {
  const { resourceId } = await params;

  return (
    <>
      <PageHeader
        title="Resource detail"
        description={`Inspect payment terms, schemas, endpoint routing, and public settlement history for ${resourceId}.`}
      />
      <ResourceDetailClientPage resourceId={resourceId} />
    </>
  );
}
