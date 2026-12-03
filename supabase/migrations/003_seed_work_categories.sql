-- ============================================================================
-- Migration 003: Seed Default Cardamom Plantation Work Categories
-- ============================================================================

INSERT INTO public.work_categories (name, description, is_default, is_active)
VALUES
  ('Cardamom Harvesting', 'Picking ripe cardamom capsules across plantation blocks', TRUE, TRUE),
  ('Weed Removal', 'Manual weeding and clearing undergrowth around cardamom clumps', TRUE, TRUE),
  ('Fertilizer Application', 'Applying organic manure, compost, or NPK fertilizers', TRUE, TRUE),
  ('Pesticide Application', 'Spraying fungicides or pest control treatments', TRUE, TRUE),
  ('Plant Maintenance', 'Trashing, pruning dried leaves, tillering, and mulching', TRUE, TRUE),
  ('Cleaning', 'Clearing drainage channels, pathways, and drying yard maintenance', TRUE, TRUE),
  ('Shade Tree Maintenance', 'Lopping and regulating overhead shade trees in the estate', TRUE, TRUE),
  ('Other Work', 'General plantation support and miscellaneous estate tasks', TRUE, TRUE)
ON CONFLICT (name) DO NOTHING;
