import { ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DiplomasApiService } from '../../core/services/diplomas-api.service';
import { PeriodoAcademicoService } from '../../core/services/periodo-academico.service';
import { RegistroControlComponent } from './registro-control';

describe('RegistroControlComponent', () => {
  beforeEach(() => {
    const periodo = new PeriodoAcademicoService();
    const actual = { Id: 77, Nombre: '2026-3', Year: 2026, Ciclo: '3', CodigoAbreviacion: 'PA', Activo: true };
    periodo.periodos.set([actual]);
    periodo.seleccionado.set(actual);
    TestBed.configureTestingModule({ providers: [{ provide: PeriodoAcademicoService, useValue: periodo }] });
  });
  beforeAll(async () => {
    await resolveComponentResources((url) => {
      const cleanUrl = url.replace(/^\.\//, '');
      return readFile(join(process.cwd(), 'src/app/features/registro-control', cleanUrl), 'utf-8');
    });
  });

  it('filtra las ceremonias por facultad y reinicia la ceremonia seleccionada', async () => {
    const api = {
      getOpcionesRegistroControl: vi.fn(() => of({
        facultades: [
          {
            id: 1,
            nombre: 'Facultad de Ingeniería',
            ceremonias: [{ id: 10, fecha: '2026-10-16T15:00:00Z', lugar: 'Auditorio Sabio Caldas', diplomas_disponibles: 12 }]
          },
          {
            id: 2,
            nombre: 'Facultad de Ciencias',
            ceremonias: [{ id: 20, fecha: '2026-11-20T15:00:00Z', lugar: 'Aduanilla de Paiba', diplomas_disponibles: 8 }]
          }
        ]
      })),
      descargarDiplomasRegistroControl: vi.fn()
    };

    await TestBed.configureTestingModule({
      imports: [RegistroControlComponent],
      providers: [{ provide: DiplomasApiService, useValue: api }]
    }).compileComponents();

    const fixture = TestBed.createComponent(RegistroControlComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(api.getOpcionesRegistroControl).toHaveBeenCalledWith(77);
    component.seleccionarFacultad(1);
    expect(component.diplomasDisponibles()).toBe(12);
    expect(component.ceremonias()).toEqual([
      expect.objectContaining({ id: 10, lugar: 'Auditorio Sabio Caldas' })
    ]);

    component.seleccionarCeremonia(10);
    component.seleccionarFacultad(2);
    expect(component.ceremoniaId()).toBeNull();
    expect(component.ceremonias()).toEqual([
      expect.objectContaining({ id: 20, lugar: 'Aduanilla de Paiba' })
    ]);
    expect(component.diplomasDisponibles()).toBe(8);
    component.periodo.seleccionado.set({ Id: 88, Nombre: '2027-1', Year: 2027, Ciclo: '1', CodigoAbreviacion: 'PA', Activo: true });
    fixture.detectChanges();
    expect(api.getOpcionesRegistroControl).toHaveBeenLastCalledWith(88);
    expect(component.facultadId()).toBeNull();
    expect(component.ceremoniaId()).toBeNull();

  });
  it.each(['message', 'error'])('muestra el detalle de descarga del MID desde %s en un Blob JSON', async (campo) => {
    const mensaje = 'No está configurada la consulta interna para el reporte de diplomas';
    const blob = new Blob([], { type: 'application/json' });
    Object.defineProperty(blob, 'text', { value: async () => JSON.stringify({ [campo]: mensaje }) });
    const api = {
      getOpcionesRegistroControl: vi.fn(() => of({ facultades: [] })),
      descargarDiplomasRegistroControl: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 409, error: blob })))
    };
    await TestBed.configureTestingModule({
      imports: [RegistroControlComponent],
      providers: [{ provide: DiplomasApiService, useValue: api }]
    }).compileComponents();
    const fixture = TestBed.createComponent(RegistroControlComponent);
    fixture.detectChanges();
    fixture.componentInstance.descargar();
    await fixture.whenStable();
    expect(fixture.componentInstance.mensaje()).toBe(mensaje);
    expect(fixture.componentInstance.descargando()).toBe(false);
  });

  it('ofrece descarga independiente del reporte con su nombre y extensión', async () => {
    const api = {
      getOpcionesRegistroControl: vi.fn(() => of({ facultades: [] })),
      descargarDiplomasRegistroControl: vi.fn(() => of(new Blob(['reporte'])))
    };
    await TestBed.configureTestingModule({ imports: [RegistroControlComponent], providers: [{ provide: DiplomasApiService, useValue: api }] }).compileComponents();
    const fixture = TestBed.createComponent(RegistroControlComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const enlace = document.createElement('a');
    const click = vi.spyOn(enlace, 'click').mockImplementation(() => {});
    vi.spyOn(document, 'createElement').mockReturnValueOnce(enlace);
    const OriginalURL = URL;
    vi.stubGlobal('URL', class extends OriginalURL {
      static createObjectURL = vi.fn(() => 'blob:reporte');
      static revokeObjectURL = vi.fn();
    });
    try {
      component.descargar(true, true);
      expect(api.descargarDiplomasRegistroControl).toHaveBeenCalledWith(undefined, undefined, true, 77, true);
      expect(enlace.download).toBe('reportes_diplomas.xlsx');
      expect(click).toHaveBeenCalledOnce();
      expect(component.mensaje()).toBe('Reporte generado correctamente.');
      expect(fixture.nativeElement.textContent).toContain('Descarga de diplomas');
      expect(fixture.nativeElement.textContent).toContain('Descargar solo reporte');
    } finally { vi.restoreAllMocks(); vi.unstubAllGlobals(); }
  });

});
