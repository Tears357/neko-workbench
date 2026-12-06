import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { CustomRecipe } from '../shared/types';

function getRecipesPath(): string {
  return path.join(app.getPath('userData'), 'custom-recipes.json');
}

export function listCustomRecipes(): CustomRecipe[] {
  const filePath = getRecipesPath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as CustomRecipe[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomRecipe(recipe: CustomRecipe): CustomRecipe[] {
  const current = listCustomRecipes();
  const idx = current.findIndex((r) => r.id === recipe.id);
  const next =
    idx >= 0
      ? current.map((r, i) => (i === idx ? recipe : r))
      : [recipe, ...current];

  const filePath = getRecipesPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function deleteCustomRecipe(id: string): CustomRecipe[] {
  const next = listCustomRecipes().filter((r) => r.id !== id);
  const filePath = getRecipesPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}
