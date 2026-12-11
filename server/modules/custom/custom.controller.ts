import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import type { Request } from 'express';

import type {
  CustomAccessoryCandidate,
  CustomAccessoryListResponse,
  CustomFavoriteItem,
  CustomProject,
  CustomProjectListResponse,
  CustomScanResponse,
  CustomSearchResponse,
  ToggleCustomFavoriteResponse,
} from '@shared/api.interface';

import { CustomAccessoryService } from './custom-accessory.service';
import { CustomFavoriteService } from './custom-favorite.service';
import { CustomProjectService } from './custom-project.service';
import { CustomSearchService } from './custom-search.service';
import {
  AddCustomProjectItemsDto,
  ApproveCandidateDto,
  CreateCustomProjectDto,
  CustomAccessoryQueryDto,
  CustomCandidateQueryDto,
  CustomProjectQueryDto,
  CustomScanDto,
  CustomSearchQueryDto,
  RejectCandidateDto,
  ToggleCustomFavoriteDto,
  UpdateCustomProjectDto,
} from './custom.dto';

const currentUserId = (req: Request): string | null => req.userContext?.userId ?? null;

@Controller('api/custom')
export class CustomController {
  constructor(
    private readonly searchService: CustomSearchService,
    private readonly accessoryService: CustomAccessoryService,
    private readonly projectService: CustomProjectService,
    private readonly favoriteService: CustomFavoriteService,
  ) {}

  @Get('search')
  search(
    @Query() query: CustomSearchQueryDto,
    @Req() req: Request,
  ): Promise<CustomSearchResponse> {
    return this.searchService.search(query.q, currentUserId(req));
  }

  @Get('accessories')
  listAccessories(
    @Query() query: CustomAccessoryQueryDto,
  ): Promise<CustomAccessoryListResponse> {
    return this.accessoryService.list(query);
  }

  @Get('accessories/candidates')
  listCandidates(
    @Query() query: CustomCandidateQueryDto,
  ): Promise<CustomAccessoryCandidate[]> {
    return this.accessoryService.listCandidates(query);
  }

  @NeedLogin()
  @Post('accessories/scan')
  scan(
    @Body() dto: CustomScanDto,
    @Req() req: Request,
  ): Promise<CustomScanResponse> {
    return this.accessoryService.scan(dto, currentUserId(req));
  }

  @NeedLogin()
  @Post('accessories/candidates/:id/approve')
  approve(
    @Param('id') id: string,
    @Body() dto: ApproveCandidateDto,
    @Req() req: Request,
  ): Promise<{ candidate: CustomAccessoryCandidate; imported: number }> {
    return this.accessoryService.approve(id, currentUserId(req), dto.items);
  }

  @NeedLogin()
  @Post('accessories/candidates/:id/reject')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectCandidateDto,
    @Req() req: Request,
  ): Promise<CustomAccessoryCandidate> {
    return this.accessoryService.reject(id, dto.note, currentUserId(req));
  }

  @NeedLogin()
  @Get('favorites')
  favorites(@Req() req: Request): Promise<CustomFavoriteItem[]> {
    const userId = currentUserId(req);
    return userId ? this.favoriteService.list(userId) : Promise.resolve([]);
  }

  @NeedLogin()
  @Post('favorites')
  toggleFavorite(
    @Body() dto: ToggleCustomFavoriteDto,
    @Req() req: Request,
  ): Promise<ToggleCustomFavoriteResponse> {
    const userId = currentUserId(req) ?? '';
    return this.favoriteService.toggle(userId, dto);
  }

  @Get('projects')
  listProjects(
    @Query() query: CustomProjectQueryDto,
  ): Promise<CustomProjectListResponse> {
    return this.projectService.list(query);
  }

  @NeedLogin()
  @Post('projects')
  createProject(
    @Body() dto: CreateCustomProjectDto,
    @Req() req: Request,
  ): Promise<CustomProject> {
    return this.projectService.create(dto, currentUserId(req));
  }

  @Get('projects/:id')
  projectDetail(@Param('id') id: string): Promise<CustomProject> {
    return this.projectService.detail(id);
  }

  @NeedLogin()
  @Patch('projects/:id')
  updateProject(
    @Param('id') id: string,
    @Body() dto: UpdateCustomProjectDto,
  ): Promise<CustomProject> {
    return this.projectService.update(id, dto);
  }

  @NeedLogin()
  @Delete('projects/:id')
  removeProject(@Param('id') id: string): Promise<{ deleted: boolean }> {
    return this.projectService.remove(id);
  }

  @NeedLogin()
  @Post('projects/:id/items')
  addItems(
    @Param('id') id: string,
    @Body() dto: AddCustomProjectItemsDto,
  ): Promise<CustomProject> {
    return this.projectService.addItems(id, dto.items ?? []);
  }

  @NeedLogin()
  @Delete('projects/:id/items/:itemId')
  removeItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ): Promise<CustomProject> {
    return this.projectService.removeItem(id, itemId);
  }
}
