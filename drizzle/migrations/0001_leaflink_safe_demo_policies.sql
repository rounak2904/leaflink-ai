DROP POLICY "Demo users can add spray records" ON public.sprays;
CREATE POLICY "Demo users can add spray records" ON public.sprays FOR INSERT TO anon, authenticated WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.plots p
    WHERE p.id = sprays.plot_id AND p.grower_id = sprays.grower_id
  )
);
DROP POLICY "Demo users can create tea lots" ON public.lots;
CREATE POLICY "Demo users can create tea lots" ON public.lots FOR INSERT TO anon, authenticated WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.plots p
    WHERE p.id = lots.plot_id AND p.grower_id = lots.grower_id
  )
);
CREATE INDEX approved_pesticides_demo_ingredient_idx ON public.approved_pesticides (is_demo, active_ingredient);