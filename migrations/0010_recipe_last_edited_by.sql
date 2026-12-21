-- "Last edited by": the user who made the most recent successful edit (PUT) of a recipe.
-- Nullable, no default and no backfill: existing recipes, and recipes never edited, stay NULL.
-- Creation does not set it. ON DELETE SET NULL (rather than the CASCADE used by recipes.user_id)
-- so deleting a user never deletes recipes they merely edited; the recipe just loses the label.
-- SQLite allows ADD COLUMN with a REFERENCES clause when the default is NULL. Purely additive.
ALTER TABLE recipes ADD COLUMN last_edited_by TEXT REFERENCES users(id) ON DELETE SET NULL;
