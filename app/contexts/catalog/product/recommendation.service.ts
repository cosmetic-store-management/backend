import { isValidId } from "../../../shared/helpers/id.js";
import { injectable, inject } from "tsyringe";
import { UserRepository } from "../../identity/user/user.repository.js";
import { ProductRepository } from "./product.repository.js";
import { mapProduct } from "./dto/product.response.dto.js";

@injectable()
export class RecommendationService {
  constructor(
    @inject(ProductRepository) private readonly productRepo: ProductRepository,
    @inject(UserRepository) private readonly userRepo: UserRepository
  ) {}

  getRecommendations = async (userId: string | null, limit = 10) => {
    if (userId && isValidId(userId)) {
      const user = await this.userRepo.findById(userId);
      if (user) {
        // 1. Get categories from recentlyViewed
        const recentProductIds = user.recentlyViewed || [];
        
        // 2. We can also get categories from completed orders
        // But for simplicity, let's just use recentlyViewed first
        
        if (recentProductIds.length > 0) {
          const recentProducts = await this.productRepo.findRaw({
            _id: { $in: recentProductIds },
            isActive: true
          });
          
          const categoryIds = recentProducts.map((p: any) => p.categoryId);
          const uniqueCategoryIds = [...new Set(categoryIds.map((id: any) => id?.toString()))].filter(Boolean);

          if (uniqueCategoryIds.length > 0) {
            const recommendedProducts = await this.productRepo.findPublic(
              {
                categoryId: { $in: uniqueCategoryIds },
                _id: { $nin: recentProductIds }, // don't recommend what they just viewed
                isActive: true,
              },
              0,
              limit,
              { sold: -1, averageRating: -1 }
            );

            if (recommendedProducts.length > 0) {
              return recommendedProducts.map((p) => mapProduct(p));
            }
          }
        }
      }
    }

    // Fallback to top selling products
    const topSelling = await this.productRepo.findPublic(
      { isActive: true },
      0,
      limit,
      { sold: -1 }
    );
      
    return topSelling.map((p) => mapProduct(p));
  };
}
