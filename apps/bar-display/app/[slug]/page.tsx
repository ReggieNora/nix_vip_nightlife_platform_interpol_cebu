import { createNixSupabaseAdminClient, createNixSupabaseClient } from '@nix/database';
import { BarDispatchKiosk, type BarVenueOverride } from '@/components/BarDispatchKiosk';

export const dynamic = 'force-dynamic';

export default async function BarDispatchVenuePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cleanSlug = decodeURIComponent(slug || '').trim().toLowerCase();

  let venueOverride: BarVenueOverride = {
    id: cleanSlug || 'interpol-cebu',
    name: cleanSlug === 'interpol-cebu' ? 'Interpol' : cleanSlug,
    slug: cleanSlug || 'interpol-cebu',
    isDemo: cleanSlug === 'interpol-cebu',
    logoUrl: null,
  };

  const supabase = createNixSupabaseAdminClient() ?? createNixSupabaseClient();
  if (supabase && cleanSlug) {
    try {
      const { data } = await supabase
        .from('venues')
        .select('id, name, slug, is_demo, logo_url')
        .eq('slug', cleanSlug)
        .maybeSingle();

      if (data) {
        venueOverride = {
          id: String(data.id),
          name: String(data.name),
          slug: String(data.slug || data.id),
          isDemo: Boolean(data.is_demo),
          logoUrl: data.logo_url ? String(data.logo_url) : null,
        };
      }
    } catch {
      // Fallback to slug metadata when offline
    }
  }

  return <BarDispatchKiosk venueOverride={venueOverride} />;
}
