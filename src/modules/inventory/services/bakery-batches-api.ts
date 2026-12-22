import { getAuthAccessToken } from '@/shared/services/auth-session'
import { getJson, postJson, putJson } from '@/shared/services/api-client'

export type MojeIngredient = { productId: number; quantity: number }
export type MojeRecipeInput = { name: string; expectedYield: number; ingredients: MojeIngredient[] }
export type MojeRecipe = MojeRecipeInput & { id: number }
export type MojeInput = {
  requestId: string
  recipeId: number
  batchCount: number
  actualIngredients?: MojeIngredient[]
  outputs: Array<MojeIngredient & { extras: MojeIngredient[] }>
  note?: string
}
type CostedIngredient = MojeIngredient & { name: string; unit: string; cost: number }
export type Moje = {
  id: number
  recipeName: string
  batchCount: number
  expectedYield: number
  actualYield: number
  baseCost: number
  totalCost: number
  baseCostPerUnit: number
  note: string | null
  createdAt: string
  ingredients: CostedIngredient[]
  outputs: Array<MojeIngredient & {
    name: string; unitCost: number; extraCost: number; salePrice: number; totalCost?: number
    estimatedMargin: number; extras: CostedIngredient[]
  }>
}
export type MojeSalesMargin = {
  productId: number; name: string; quantity: number; revenue: number
  cost: number; margin: number; marginPerUnit: number
}

const path = '/inventory/bakery-batches'
const auth = () => ({ accessToken: getAuthAccessToken() })

export const mojeQueryKey = ['inventory', 'bakery-batches'] as const
export const getMojeRecipes = () => getJson<MojeRecipe[]>(`${path}/recipes`, auth())
export const getMojes = () => getJson<Moje[]>(path, auth())
export const getMojeSalesMargins = () => getJson<MojeSalesMargin[]>(`${path}/sales-margins`, auth())
export const registerMoje = (input: MojeInput) => postJson<Moje, MojeInput>(path, input, auth())
export function saveMojeRecipe(input: MojeRecipeInput, id?: number) {
  return id === undefined
    ? postJson<MojeRecipe, MojeRecipeInput>(`${path}/recipes`, input, auth())
    : putJson<MojeRecipe, MojeRecipeInput>(`${path}/recipes/${id}`, input, auth())
}
