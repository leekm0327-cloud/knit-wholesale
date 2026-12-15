import { z } from "zod";

export function canRegisterStaffProduct(staff?: { active: number; staffRole: string } | null) {
  return staff?.active === 1 && staff.staffRole === "lead";
}

// Keep the staff write contract independent of the admin product schema.
const detailKey = z.enum([
  "tagline", "description", "specifications", "compatibility", "recommendedUse",
  "blendRatio", "blendComponents", "country", "region", "farm", "farmer",
  "variety", "process", "altitude", "flavorNotes", "roastLevel", "tastingNotes",
  "acidity", "body", "brewMethods", "originProcess", "recipeType",
  "espBasket", "espTemp", "espDose", "espYield", "espTime",
  "filDripper", "filPaper", "filDose", "filGrind", "filWater", "filTemp", "filTime",
]);
const image = z.string().refine(value => {
  const prefix = /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.exec(value);
  if (!prefix) return false;
  const data = value.slice(prefix[0].length);
  const bytes = data.length * 3 / 4 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  return bytes > 0 && bytes <= 5 * 1024 * 1024 && data.length % 4 === 0 && /^[\w+/]+={0,2}$/.test(data);
}, "이미지는 장당 5MB 이하의 JPG, PNG, WebP, GIF, AVIF 파일을 사용해 주세요.");

export const staffProductSchema = z.object({
  name: z.string().trim().min(1, "상품명을 입력해 주세요.").max(200),
  category: z.string().trim().min(1, "상품 분류를 선택해 주세요."),
  origin: z.string().trim().max(2000).default(""),
  price: z.number().int().safe().positive("판매 단가를 1원 이상 입력해 주세요."),
  minOrderQty: z.number().int().safe().nonnegative().default(0),
  available: z.boolean().default(true),
  detailTemplate: z.enum(["blend", "single"]).default("single"),
  detail: z.record(detailKey, z.string().max(10000)).default({}),
  thumbnail: z.union([z.literal(""), image]).default(""),
  images: z.array(image).max(10).default([]),
}).strict().refine(
  v => v.images.reduce((total, i) => total + i.length, v.thumbnail.length) <= 47 * 1024 * 1024,
  "이미지 총 용량이 큽니다. 파일 크기나 개수를 줄여 주세요.",
);
