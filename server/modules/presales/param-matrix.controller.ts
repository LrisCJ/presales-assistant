import { Controller, Get, Query } from '@nestjs/common';

import { MatrixQueryDto } from './dto/presales.dto';
import { ParamMatrixService } from './param-matrix.service';

@Controller('api/presales/params')
export class ParamMatrixController {
  constructor(private readonly matrixService: ParamMatrixService) {}

  @Get()
  getMatrix(@Query() query: MatrixQueryDto) {
    return this.matrixService.getTable(query);
  }
}
