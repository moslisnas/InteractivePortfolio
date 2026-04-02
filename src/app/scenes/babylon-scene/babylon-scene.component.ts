import { Component, AfterViewInit, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Engine, Scene, ArcRotateCamera, Mesh, Vector3 } from '@babylonjs/core';
import { PortfolioDataService } from '../../core/portfolio-data.service';
import { InteractionService } from '../../core/interaction.service';
import { InteractivePoint } from '../../shared/models/interactive-point.model';
import { SceneBuilder } from './scene-builder';
import { loadCharacterModel } from './mesh-factory';
import { PlayerController } from './player-controller';

@Component({
  selector: 'app-babylon-scene',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './babylon-scene.component.html',
  styleUrls: ['./babylon-scene.component.scss']
})
export class BabylonSceneComponent implements AfterViewInit, OnDestroy {
  @ViewChild('renderCanvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;
  private engine?: Engine;
  private scene?: Scene;
  private portfolioPoints: InteractivePoint[] = [];
  showGuides = false;
  private guideObjects: Mesh[] = [];
  private meshes: { [key: string]: any } = {};
  private playerController?: PlayerController;

  constructor(
    private portfolioDataService: PortfolioDataService,
    private interactionService: InteractionService
  ) {}

  ngAfterViewInit(): void {
    const canvas = this.canvasRef.nativeElement;
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new Scene(this.engine);
    const { camera, guideObjects } = SceneBuilder.setupScene(this.scene, canvas, this.interactionService);
    this.guideObjects = guideObjects;
    // apply initial visibility based on default
    this.guideObjects.forEach((g) => (g.isVisible = this.showGuides));

    this.playerController = new PlayerController(this.interactionService);
    this.playerController.attachCamera(camera);
    this.playerController.setMeshes(this.meshes);

    this.loadPortfolioData().then(() => {
      this.playerController?.setMeshes(this.meshes);
    });

    this.engine.runRenderLoop(() => {
      this.playerController?.update();
      this.scene?.render();
    });

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.playerController.onKeyDown);
    window.addEventListener('keyup', this.playerController.onKeyUp);
  }


  private async loadPortfolioData(): Promise<void> {
    return new Promise((resolve) => {
      this.portfolioDataService.loadDataPoints().subscribe(async (points) => {
        console.log('Portfolio data points loaded:', points);
        this.portfolioPoints = points;
        this.createInteractiveCubes();
        
        // Initialize terrain after character is loaded
        await this.initializeTerrainAreas();
        
        resolve();
      });
    });
  }

  private createInteractiveCubes(): void {
    if (!this.scene) return;
    // Only create the player and place it at the world origin
    console.log('Creating only the player mesh');
    const playerPoint = this.portfolioPoints.find((p) => p.id === 'player');
    if (!playerPoint) {
      console.warn('No player point found in portfolio data');
      return;
    }

    (async () => {
      console.log('Starting to load character model...');
      const mesh = await loadCharacterModel(this.scene!, playerPoint);
      if (mesh) {
        mesh.position = new Vector3(0, 0, 0);
        console.log('Character mesh loaded and positioned at', mesh.position);
        console.log('Character mesh visibility:', mesh.isVisible);
        console.log('Character mesh children:', mesh.getChildren().length);
        this.interactionService.registerMesh(playerPoint.id, mesh);
        this.meshes[playerPoint.id] = mesh;
        this.playerController?.attachPlayer(mesh);
        console.log('Character setup complete');
      } else {
        console.error('Failed to load character mesh');
      }
    })();
  }

  toggleGuides(): void {
    this.showGuides = !this.showGuides;
    this.guideObjects.forEach((obj) => {
      obj.isVisible = this.showGuides;
    });
  }

  /**
   * Adds a single terrain tile from a GLB model at the given position.
   * Use this for fine-grained placement (one tile per call).
   */
  async addTerrainTile(
    assetPath: string,
    position: Vector3,
    rotation: Vector3 = Vector3.Zero(),
    scale: Vector3 = new Vector3(2, 1, 2)
  ): Promise<Mesh | null> {
    if (!this.scene) return null;
    const container = await SceneBuilder.createTerrainTile(this.scene, assetPath, position, rotation, scale);
    if (container) {
      // Only add to collision meshes if it's an obstacle (trees, river), not ground/path
      if (assetPath.includes('tree') || assetPath.includes('river')) {
        this.meshes[`terrain-${position.x}-${position.z}-${Date.now()}`] = container;
      }
    }
    return container;
  }

  /**
   * Adds a rectangular area of tiles from a GLB model using a min/max corner.
   * This calls `SceneBuilder.generateTerrainArea` internally.
   */
  async addTerrainArea(
    assetPath: string,
    minCorner: Vector3,
    maxCorner: Vector3,
    tileSize: number = 2,
    scale: Vector3 = new Vector3(1, 1, 1)
  ): Promise<void> {
    if (!this.scene) return;
    await SceneBuilder.generateTerrainArea(this.scene, assetPath, minCorner, maxCorner, tileSize, scale);
  }

  /**
   * (Optional) Initialize terrain areas at startup. This is disabled by default.
   * Call `addTerrainTile()` or `addTerrainArea()` from your own code to add floors.
   */
  private async initializeTerrainAreas(): Promise<void> {
    if (!this.scene) return;

    const tileWidth = 2;
    this.createInitialPath(tileWidth);
    this.createInitialTopRiver(tileWidth);
    //this.addTerrainArea('/assets/kenney_nature-kit/Models/GLTF format/ground_grass.glb', new Vector3(-4, 0, -6), new Vector3(60, 0, -14), tileWidth, new Vector3(tileWidth, 1, tileWidth));
    this.createInitialBottomGrass(tileWidth);
    this.createInitialLeftGrass(tileWidth);
    this.createInitialLeftForest(tileWidth);
    this.createInitialBottomForest(tileWidth);
  }

  private async createInitialPath(tileWidth:number): Promise<void> {;
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const default90Rotation = new Vector3(0, Math.PI / 2, 0);
    const default180Rotation = new Vector3(0, Math.PI, 0);

    const dirtAssetGrass = '/assets/kenney_nature-kit/Models/GLTF format/ground_grass.glb';
    const startPositionTopGrass = new Vector3(0, 0, 4);
    const startPositionBottomGrass = new Vector3(0, 0, -4);
    const dirtAssetPathOpen = '/assets/kenney_nature-kit/Models/GLTF format/ground_pathOpen.glb';
    const dirtAssetPathBorder = '/assets/kenney_nature-kit/Models/GLTF format/ground_pathSide.glb';
    const dirtAssetPathCorner = '/assets/kenney_nature-kit/Models/GLTF format/ground_pathCorner.glb';
    const startPositionPathOpen = new Vector3(0, 0, 0);
    const startPositionPathTopBorder = new Vector3(0, 0, 2);
    const startPositionPathBottomBorder = new Vector3(0, 0, -2);
    await this.addTerrainTile(dirtAssetGrass, new Vector3(-2, 0, 4), defaultRotation, defaultScale);
    await this.addTerrainTile(dirtAssetPathCorner, new Vector3(-2, 0, 2), default90Rotation, defaultScale);
    await this.addTerrainTile(dirtAssetPathBorder, new Vector3(-2, 0, 0), default90Rotation, defaultScale);
    await this.addTerrainTile(dirtAssetPathCorner, new Vector3(-2, 0, -2), defaultRotation, defaultScale);
    await this.addTerrainTile(dirtAssetGrass, new Vector3(-2, 0, -4), defaultRotation, defaultScale);
    const pathWidthTiles = 4;
    const pathLength = 28;
    for(let i=0; i<=pathWidthTiles; i++) {
      await this.addTerrainTile(dirtAssetGrass, new Vector3(-tileWidth*2, 0, 4-(i*2)), defaultRotation, defaultScale);
    }
    for(let i=0; i<=pathLength; i++) {
      let currentPositionGrassTop = startPositionTopGrass.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionGrassTop, defaultRotation, defaultScale);
      let currentPositionGrassBottom = startPositionBottomGrass.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionGrassBottom, defaultRotation, defaultScale);
      let currentPositionPathOpen = startPositionPathOpen.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetPathOpen, currentPositionPathOpen, defaultRotation, defaultScale);
      let currentPositionPathTopBorder = startPositionPathTopBorder.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetPathBorder, currentPositionPathTopBorder, default180Rotation, defaultScale);
      let currentPositionPathBottomBorder = startPositionPathBottomBorder.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetPathBorder, currentPositionPathBottomBorder, defaultRotation, defaultScale);
    }
  }
  
  private async createInitialTopRiver(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const dirtAssetRiverBorder = '/assets/kenney_nature-kit/Models/GLTF format/ground_riverSide.glb';
    const dirtAssetRiverOpen = '/assets/kenney_nature-kit/Models/GLTF format/ground_riverOpen.glb';
    const startPositionRiverBorder = new Vector3(-64, 0, 6);
    const startPositionRiverOpen1 = new Vector3(-64, 0, 8);
    const startPositionRiverOpen2 = new Vector3(-64, 0, 10);
    const startPositionRiverOpen3 = new Vector3(-64, 0, 12);
    const startPositionRiverOpen4 = new Vector3(-64, 0, 14);
    const startPositionRiverOpen5 = new Vector3(-64, 0, 16);
    const startPositionRiverOpen6 = new Vector3(-64, 0, 18);
    const startPositionRiverOpen7 = new Vector3(-64, 0, 20);
    const startPositionRiverOpen8 = new Vector3(-64, 0, 22);
    const startPositionRiverOpen9 = new Vector3(-64, 0, 24);
    const startPositionRiverOpen10 = new Vector3(-64, 0, 26);
    const startPositionRiverOpen11 = new Vector3(-64, 0, 28);
    const startPositionRiverOpen12 = new Vector3(-64, 0, 30);
    const startPositionRiverOpen13 = new Vector3(-64, 0, 32);
    const riverLength = 60;
    for(let i=0; i<=riverLength; i++) {
      let currentPositionRiverBorder = startPositionRiverBorder.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverBorder, currentPositionRiverBorder, defaultRotation, defaultScale);
      let currentPositionRiverOpen = startPositionRiverOpen1.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen2.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen3.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen4.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen5.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen6.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen7.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen8.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen9.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen10.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen11.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen12.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
      currentPositionRiverOpen = startPositionRiverOpen13.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetRiverOpen, currentPositionRiverOpen, defaultRotation, defaultScale);
    }
  }

  private async createInitialBottomGrass(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const dirtAssetGrass = '/assets/kenney_nature-kit/Models/GLTF format/ground_grass.glb';
    const startPositionBottomGrass1 = new Vector3(-64, 0, -6);
    const startPositionBottomGrass2 = new Vector3(-64, 0, -8);
    const startPositionBottomGrass3 = new Vector3(-64, 0, -10);
    const startPositionBottomGrass4 = new Vector3(-64, 0, -12);
    const startPositionBottomGrass5 = new Vector3(-64, 0, -14);
    const grassLength = 60;
    for(let i=0; i<=grassLength; i++) {
      let currentPositionBottomGrass = startPositionBottomGrass1.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionBottomGrass, defaultRotation, defaultScale);
      currentPositionBottomGrass = startPositionBottomGrass2.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionBottomGrass, defaultRotation, defaultScale);
      currentPositionBottomGrass = startPositionBottomGrass3.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionBottomGrass, defaultRotation, defaultScale);
      currentPositionBottomGrass = startPositionBottomGrass4.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionBottomGrass, defaultRotation, defaultScale);
      currentPositionBottomGrass = startPositionBottomGrass5.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionBottomGrass, defaultRotation, defaultScale);
    }
  }

  private async createInitialLeftGrass(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const dirtAssetGrass = '/assets/kenney_nature-kit/Models/GLTF format/ground_grass.glb';
    const startPositionLeftGrass1 = new Vector3(-64, 0, 4);
    const startPositionLeftGrass2 = new Vector3(-64, 0, 2);
    const startPositionLeftGrass3 = new Vector3(-64, 0, 0);
    const startPositionLeftGrass4 = new Vector3(-64, 0, -2);
    const startPositionLeftGrass5 = new Vector3(-64, 0, -4);
    const grassLength = 29;
    for(let i=0; i<=grassLength; i++) {
      let currentPositionLeftGrass = startPositionLeftGrass1.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionLeftGrass, defaultRotation, defaultScale);
      currentPositionLeftGrass = startPositionLeftGrass2.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionLeftGrass, defaultRotation, defaultScale);
      currentPositionLeftGrass = startPositionLeftGrass3.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionLeftGrass, defaultRotation, defaultScale);
      currentPositionLeftGrass = startPositionLeftGrass4.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionLeftGrass, defaultRotation, defaultScale);
      currentPositionLeftGrass = startPositionLeftGrass5.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetGrass, currentPositionLeftGrass, defaultRotation, defaultScale);
    }
  }

  private async createInitialBottomForest(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const dirtAssetForest = '/assets/kenney_nature-kit/Models/GLTF format/tree_default_dark.glb';
    const startPositionBottomForest1 = new Vector3(-64, 0, -6);
    const startPositionBottomForest2 = new Vector3(-64, 0, -8);
    const startPositionBottomForest3 = new Vector3(-64, 0, -10);
    const startPositionBottomForest4 = new Vector3(-64, 0, -12);
    const startPositionBottomForest5 = new Vector3(-64, 0, -14);
    const ForestLength = 60;
    for(let i=0; i<=ForestLength; i++) {
      let currentPositionBottomForest = startPositionBottomForest1.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionBottomForest, defaultRotation, defaultScale);
      currentPositionBottomForest = startPositionBottomForest2.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionBottomForest, defaultRotation, defaultScale);
      currentPositionBottomForest = startPositionBottomForest3.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionBottomForest, defaultRotation, defaultScale);
      currentPositionBottomForest = startPositionBottomForest4.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionBottomForest, defaultRotation, defaultScale);
      currentPositionBottomForest = startPositionBottomForest5.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionBottomForest, defaultRotation, defaultScale);
    }
  }

  private async createInitialLeftForest(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const dirtAssetForest = '/assets/kenney_nature-kit/Models/GLTF format/tree_default_dark.glb';
    const startPositionLeftForest1 = new Vector3(-64, 0, 4);
    const startPositionLeftForest2 = new Vector3(-64, 0, 2);
    const startPositionLeftForest3 = new Vector3(-64, 0, 0);
    const startPositionLeftForest4 = new Vector3(-64, 0, -2);
    const startPositionLeftForest5 = new Vector3(-64, 0, -4);
    const ForestLength = 30;
    for(let i=0; i<=ForestLength; i++) {
      let currentPositionLeftForest = startPositionLeftForest1.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionLeftForest, defaultRotation, defaultScale);
      currentPositionLeftForest = startPositionLeftForest2.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionLeftForest, defaultRotation, defaultScale);
      currentPositionLeftForest = startPositionLeftForest3.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionLeftForest, defaultRotation, defaultScale);
      currentPositionLeftForest = startPositionLeftForest4.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionLeftForest, defaultRotation, defaultScale);
      currentPositionLeftForest = startPositionLeftForest5.add(new Vector3(i * tileWidth, 0, 0));
      await this.addTerrainTile(dirtAssetForest, currentPositionLeftForest, defaultRotation, defaultScale);
    }
  }

  private onResize = () => {
    this.engine?.resize();
  };

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.playerController?.onKeyDown as EventListener);
    window.removeEventListener('keyup', this.playerController?.onKeyUp as EventListener);
    this.scene?.dispose();
    this.engine?.dispose();
  }
}
