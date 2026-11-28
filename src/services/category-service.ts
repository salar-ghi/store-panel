import apiClient from '@/lib/api-client';
import { Category, CreateCategoryRequest, CategoryBrandRelation } from '@/types/category';

export class CategoryService {
  static async getAllCategories(): Promise<Category[]> {
    const response = await apiClient.get<Category[]>('/api/Category/categories');
    return response.data;
  }

  static async getCategoryById(id: number): Promise<Category> {
    const response = await apiClient.get<Category>(`/api/Category/categories/${id}`);
    return response.data;
  }

  static async createCategory(categoryData: CreateCategoryRequest): Promise<Category> {
    const response = await apiClient.post<Category>('/api/Category/categories', categoryData);
    return response.data;
  }

  static async updateCategory(id: number, categoryData: CreateCategoryRequest): Promise<Category> {
    const response = await apiClient.put<Category>(`/api/Category/categories/${id}`, categoryData);
    return response.data;
  }

  static async deleteCategory(id: number): Promise<void> {
    await apiClient.delete(`/api/Category/categories/${id}`);
  }

  static async getCategoryBrandRelations(categoryId: number): Promise<CategoryBrandRelation[]> {
    const response = await apiClient.get<CategoryBrandRelation[]>(`/api/Category/categories/${categoryId}/brands`);
    return response.data;
  }
}
