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
    console.log('Starting terrain initialization...');
    
    await this.createInitialPath(tileWidth);
    console.log('Path created');
    
    await this.createInitialTopRiver(tileWidth);
    console.log('Top river created');
    
    await this.createInitialLeftForest(tileWidth);
    console.log('Left forest and grass created');
    
    await this.createInitialBottomForest(tileWidth);
    console.log('Bottom forest and grass created');
    
    console.log('Terrain initialization complete');
  }

  private async createInitialPath(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const default90Rotation = new Vector3(0, Math.PI / 2, 0);
    const default180Rotation = new Vector3(0, Math.PI, 0);

    const dirtAssetGrass = '/assets/kenney_nature-kit/Models/GLTF format/ground_grass.glb';
    const dirtAssetPathOpen = '/assets/kenney_nature-kit/Models/GLTF format/ground_pathOpen.glb';
    const dirtAssetPathBorder = '/assets/kenney_nature-kit/Models/GLTF format/ground_pathSide.glb';
    const dirtAssetPathCorner = '/assets/kenney_nature-kit/Models/GLTF format/ground_pathCorner.glb';
    
    // Individual tiles at the start
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetPathCorner, new Vector3(-2, 0, 2), new Vector3(-2, 0, 2), tileWidth, defaultScale, default90Rotation);
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetPathBorder, new Vector3(-2, 0, 0), new Vector3(-2, 0, 0), tileWidth, defaultScale, default90Rotation);
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetPathCorner, new Vector3(-2, 0, -2), new Vector3(-2, 0, -2), tileWidth, defaultScale, defaultRotation);
    
    // Create grass area ABOVE the path (z from 4 to 4)
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetGrass, new Vector3(-2, 0, 4), new Vector3(56, 0, 4), tileWidth, defaultScale, defaultRotation);
    // Create grass area BELOW the path (z from -4 to -4)
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetGrass, new Vector3(-2, 0, -4), new Vector3(56, 0, -4), tileWidth, defaultScale, defaultRotation);

    // Path open row (rendered on top, so it covers the grass)
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetPathOpen, new Vector3(0, 0, 0), new Vector3(56, 0, 0), tileWidth, defaultScale, defaultRotation);
    // Path borders
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetPathBorder, new Vector3(0, 0, 2), new Vector3(56, 0, 2), tileWidth, defaultScale, default180Rotation);
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetPathBorder, new Vector3(0, 0, -2), new Vector3(56, 0, -2), tileWidth, defaultScale, defaultRotation);
  }
  
  private async createInitialTopRiver(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const dirtAssetRiverBorder = '/assets/kenney_nature-kit/Models/GLTF format/ground_riverSide.glb';
    const dirtAssetRiverOpen = '/assets/kenney_nature-kit/Models/GLTF format/ground_riverOpen.glb';
    
    // Create border row using instancing
    const borderMeshes = await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetRiverBorder, new Vector3(-64, 0, 6), new Vector3(56, 0, 6), tileWidth, defaultScale, defaultRotation);
    borderMeshes.forEach(mesh => {
      this.meshes[`terrain-${mesh.position.x}-${mesh.position.z}-${Date.now()}`] = mesh;
    });
    
    // Create all open rows in one instanced area
    const openMeshes = await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetRiverOpen, new Vector3(-64, 0, 8), new Vector3(56, 0, 32), tileWidth, defaultScale, defaultRotation);
    openMeshes.forEach(mesh => {
      this.meshes[`terrain-${mesh.position.x}-${mesh.position.z}-${Date.now()}`] = mesh;
    });
  }

  private async createInitialBottomForest(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const dirtAssetGrass = '/assets/kenney_nature-kit/Models/GLTF format/ground_grass.glb';
    const dirtAssetForest = '/assets/kenney_nature-kit/Models/GLTF format/tree_default_dark.glb';
    
    // Create grass area first
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetGrass, new Vector3(-64, 0, -14), new Vector3(56, 0, -6), tileWidth, defaultScale, defaultRotation);
    
    // Create all bottom forest rows in one instanced area
    const forestMeshes = await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetForest, new Vector3(-64, 0, -14), new Vector3(56, 0, -6), tileWidth, defaultScale, defaultRotation);
    forestMeshes.forEach(mesh => {
      this.meshes[`terrain-${mesh.position.x}-${mesh.position.z}-${Date.now()}`] = mesh;
    });
  }

  private async createInitialLeftForest(tileWidth:number): Promise<void> {
    const defaultScale = new Vector3(tileWidth, 1, tileWidth);
    const defaultRotation = new Vector3(0, 0, 0);
    const dirtAssetGrass = '/assets/kenney_nature-kit/Models/GLTF format/ground_grass.glb';
    const dirtAssetForest = '/assets/kenney_nature-kit/Models/GLTF format/tree_default_dark.glb';
    
    // Create grass area first
    await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetGrass, new Vector3(-64, 0, -4), new Vector3(-4, 0, 4), tileWidth, defaultScale, defaultRotation);
    
    // Create all left forest rows in one instanced area
    const forestMeshes = await SceneBuilder.createTerrainAreaInstanced(this.scene!, dirtAssetForest, new Vector3(-64, 0, -4), new Vector3(-4, 0, 4), tileWidth, defaultScale, defaultRotation);
    forestMeshes.forEach(mesh => {
      this.meshes[`terrain-${mesh.position.x}-${mesh.position.z}-${Date.now()}`] = mesh;
    });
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
